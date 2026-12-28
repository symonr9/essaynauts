// Essaynauts for Windows: starts the bundled local server, opens its window and owns the tray icon.
// Written for the C# 5 compiler that ships with Windows, so building needs no extra toolchain.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Essaynauts")]
[assembly: AssemblyProduct("Essaynauts")]

namespace Essaynauts
{
    static class Program
    {
        const int PreferredPort = 47821;

        [STAThread]
        static int Main(string[] args)
        {
            string install = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
            Engine.Locate(install);
            return Run(install, Array.IndexOf(args, "--quit") >= 0);
        }

        /// <summary>Separate from Main, so nothing here loads before the engine's folder is known.</summary>
        [MethodImpl(MethodImplOptions.NoInlining)]
        static int Run(string install, bool quit)
        {
            string data = Checks.DataRoot;
            if (string.IsNullOrEmpty(data))
                data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Essaynauts", "library");

            // One launcher per installation and library. The names are private to this Windows session.
            string identity = Hash.Sha256(install.ToLowerInvariant() + "|" + data.ToLowerInvariant()).Substring(0, 32);
            bool first;
            using (Mutex running = new Mutex(true, @"Local\Essaynauts-" + identity, out first))
            using (EventWaitHandle openAgain = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Essaynauts-open-" + identity))
            using (EventWaitHandle quitRequest = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Essaynauts-quit-" + identity))
            {
                if (!first)
                {
                    if (!quit)
                    {
                        // Windows lets only the program the reader just used bring a window forward.
                        AllowSetForegroundWindow(-1);
                        openAgain.Set();
                        return 0;
                    }
                    quitRequest.Set();
                    try { if (!running.WaitOne(TimeSpan.FromSeconds(90))) return 1; }
                    catch (AbandonedMutexException) { }
                    running.ReleaseMutex();
                    return 0;
                }
                try
                {
                    if (quit) return 0;
                    Application.EnableVisualStyles();
                    Application.SetCompatibleTextRenderingDefault(false);
                    bool reopen;
                    using (Tray tray = new Tray(new Server(install, data, PreferredPort), data, openAgain, quitRequest))
                    {
                        Application.Run(tray);
                        reopen = tray.OpenRequested || openAgain.WaitOne(0);
                    }
                    if (!reopen) return 0;
                }
                finally { running.ReleaseMutex(); }
            }
            // The reader opened Essaynauts again while it was closing.
            Process.Start(Assembly.GetExecutingAssembly().Location);
            return 0;
        }

        [DllImport("user32.dll")]
        static extern bool AllowSetForegroundWindow(int process);
    }

    static class Hash
    {
        public static string Sha256(string text)
        {
            using (SHA256 hash = SHA256.Create()) return Hex(hash.ComputeHash(Encoding.UTF8.GetBytes(text)));
        }

        public static string Hex(byte[] bytes)
        {
            return BitConverter.ToString(bytes).Replace("-", "").ToLowerInvariant();
        }

        public static string Random(int bytes)
        {
            byte[] value = new byte[bytes];
            using (RandomNumberGenerator source = RandomNumberGenerator.Create()) source.GetBytes(value);
            return Hex(value);
        }
    }

    /// <summary>Settings for the separate test installer. The released launcher is compiled without them.</summary>
    static class Checks
    {
#if CHECKS
        public static readonly string DataRoot = Environment.GetEnvironmentVariable("ESSAYNAUTS_DATA_ROOT") ?? FromSetup();
        /// <summary>Setup cannot pass the check's variables on, so it names the library.</summary>
        static string FromSetup()
        {
            foreach (string part in Environment.GetCommandLineArgs())
                if (part.StartsWith("--data=")) return part.Substring(7);
            return null;
        }
        public static readonly string TraceFile = Environment.GetEnvironmentVariable("ESSAYNAUTS_LAUNCHER_TRACE");
        /// <summary>Open real windows during a check and let it drive them through this port.</summary>
        public static readonly string WindowPort = Environment.GetEnvironmentVariable("ESSAYNAUTS_LAUNCHER_WINDOW_PORT");
        /// <summary>Hold a retry question until this file appears, then choose Retry.</summary>
        public static readonly string RetryFile = Environment.GetEnvironmentVariable("ESSAYNAUTS_LAUNCHER_RETRY_FILE");
#else
        public static readonly string DataRoot = null;
        public static readonly string TraceFile = null;
        public static readonly string WindowPort = null;
        public static readonly string RetryFile = null;
#endif
    }

    /// <summary>
    /// Replaces the browser and message boxes with a text file while an automated check drives the launcher.
    /// </summary>
    static class Trace
    {
        static readonly string Target = Checks.TraceFile;
        public static bool Active { get { return !string.IsNullOrEmpty(Target); } }
        public static void Write(string kind, string text)
        {
            File.AppendAllText(Target, kind + "\t" + text.Replace("\r", " ").Replace("\n", " ") + Environment.NewLine);
        }
    }

    enum StopResult { Stopped, Busy, NoAnswer }

    /// <summary>The bundled server process. This class never stops a process it did not start.</summary>
    sealed class Server
    {
        readonly string install;
        readonly string data;
        readonly int preferredPort;
        readonly string key = Hash.Random(32);
        readonly object gate = new object();
        readonly Log log;
        readonly ProcessJob job = new ProcessJob();
        Process process;
        volatile bool stopping;
        volatile bool proven;

        public int Port { get; private set; }
        public event Action Ended;

        public Server(string install, string data, int preferredPort)
        {
            this.install = install;
            this.data = data;
            this.preferredPort = preferredPort;
            log = new Log(Path.Combine(Path.GetDirectoryName(data), "logs"));
        }

        /// <summary>Start and wait until the listener proves it is this server. Returns null, or what went wrong.</summary>
        public string Start()
        {
            // Each version has its own folder, so an interrupted upgrade leaves the earlier one able to run.
            string program = Path.Combine(install, "versions", Application.ProductVersion);
            string node = Path.Combine(program, "runtime", "node.exe");
            string script = Path.Combine(program, "app", "start.cjs");
            if (!File.Exists(node) || !File.Exists(script))
                return "Some application files are missing. Run the Essaynauts installer again. Your library is kept.";
            for (int attempt = 0; attempt < 3; attempt++)
            {
                stopping = proven = false;
                Port = FindPort(attempt == 0 && Port != 0 ? Port : preferredPort, attempt > 0);
                Process started = Launch(node, script);
                for (int waited = 0; waited < 60000 && !started.HasExited; waited += 150)
                {
                    Reply reply = Call("ready", 5000);
                    if (reply != null && reply.Status == 200)
                    {
                        proven = true;
                        log.Write("launcher_ready");
                        started.EnableRaisingEvents = true;
                        started.Exited += delegate { if (!stopping && Ended != null) Ended(); };
                        if (started.HasExited && !stopping) break;
                        return null;
                    }
                    Thread.Sleep(150);
                }
                log.Write("launcher_start_failed");
                Kill();
            }
            return "Essaynauts could not start. Your library is unchanged.";
        }

        Process Launch(string node, string script)
        {
            ProcessStartInfo info = new ProcessStartInfo(node, "\"" + script + "\"");
            info.WorkingDirectory = Path.GetDirectoryName(script);
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            info.RedirectStandardOutput = true;
            info.RedirectStandardError = true;
            info.StandardOutputEncoding = Encoding.UTF8;
            // Start from a clean slate so a developer's settings cannot point this build at another profile.
            List<string> inherited = new List<string>();
            foreach (string name in info.EnvironmentVariables.Keys)
                if (Regex.IsMatch(name, "^(essaynauts_|node_|npm_|next_)", RegexOptions.IgnoreCase)) inherited.Add(name);
            foreach (string name in inherited) info.EnvironmentVariables.Remove(name);
            info.EnvironmentVariables["NODE_ENV"] = "production";
            info.EnvironmentVariables["NEXT_TELEMETRY_DISABLED"] = "1";
            info.EnvironmentVariables["HOSTNAME"] = "127.0.0.1";
            info.EnvironmentVariables["PORT"] = Port.ToString();
            info.EnvironmentVariables["ESSAYNAUTS_INSTALLED"] = "1";
            info.EnvironmentVariables["ESSAYNAUTS_PROFILE"] = "personal";
            info.EnvironmentVariables["ESSAYNAUTS_DATA_ROOT"] = data;
            info.EnvironmentVariables["ESSAYNAUTS_CONTROL_SECRET"] = key;
            Process next = new Process();
            next.StartInfo = info;
            next.OutputDataReceived += delegate(object sender, DataReceivedEventArgs line) { log.Server(line.Data); };
            next.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs line) { log.ServerError(line.Data); };
            next.Start();
            // If this launcher is ended from outside, Windows ends the server too instead of leaving it hidden.
            job.Add(next);
            next.BeginOutputReadLine();
            next.BeginErrorReadLine();
            lock (gate) process = next;
            return next;
        }

        static int FindPort(int preferred, bool skipPreferred)
        {
            if (!skipPreferred)
            {
                try { return Probe(preferred); }
                catch (SocketException) { }
            }
            return Probe(0);
        }

        static int Probe(int port)
        {
            TcpListener listener = new TcpListener(IPAddress.Loopback, port);
            listener.ExclusiveAddressUse = true;
            listener.Start();
            try { return ((IPEndPoint)listener.LocalEndpoint).Port; }
            finally { listener.Stop(); }
        }

        public void Note(string code)
        {
            log.Write(code);
        }

        /// <summary>True while the server that proved itself is running at this port.</summary>
        public bool Serves(int port)
        {
            return proven && port == Port && Running;
        }

        public bool Running
        {
            get { lock (gate) return process != null && !process.HasExited; }
        }

        public StopResult Stop()
        {
            Process current;
            lock (gate) current = process;
            if (current == null || current.HasExited) return StopResult.Stopped;
            stopping = true;
            Reply reply = Call("stop", 20000);
            if (reply != null && reply.Status == 200 && current.WaitForExit(10000)) return StopResult.Stopped;
            if (current.HasExited) return StopResult.Stopped;
            stopping = false;
            return reply != null && reply.Status == 409 ? StopResult.Busy : StopResult.NoAnswer;
        }

        /// <summary>End only the process started here. Confirmed saves are already on disk.</summary>
        public void Kill()
        {
            lock (gate)
            {
                stopping = true;
                try
                {
                    if (process != null && !process.HasExited)
                    {
                        process.Kill();
                        process.WaitForExit(10000);
                    }
                }
                catch (InvalidOperationException) { }
                catch (System.ComponentModel.Win32Exception) { }
            }
        }

        string Sign(string text)
        {
            using (HMACSHA256 hash = new HMACSHA256(Encoding.UTF8.GetBytes(key)))
                return Hash.Hex(hash.ComputeHash(Encoding.UTF8.GetBytes(text)));
        }

        static long Now()
        {
            return (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
        }

        /// <summary>An address that signs one browser tab in. It works once, for one minute.</summary>
        public string Address(string page)
        {
            string signed = (Now() + 60000) + " " + Hash.Random(16);
            return "http://127.0.0.1:" + Port + "/open?ticket=" + signed.Replace(' ', '.') + "." + Sign("ticket " + signed) + "&next=" + page;
        }

        sealed class Reply
        {
            public int Status;
        }

        /// <summary>Returns null unless the listener proves that it holds this launcher's key.</summary>
        Reply Call(string action, int timeout)
        {
            string path = "/api/control/" + action;
            string at = Now().ToString();
            string nonce = Hash.Random(16);
            HttpWebRequest request = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + Port + path);
            request.Method = "POST";
            request.ContentLength = 0;
            request.Proxy = null;
            request.AllowAutoRedirect = false;
            request.KeepAlive = false;
            request.Timeout = timeout;
            request.Headers["x-essaynauts-control"] = at + "." + nonce + "." + Sign("control POST " + path + " " + at + " " + nonce);
            HttpWebResponse response = null;
            try { response = (HttpWebResponse)request.GetResponse(); }
            catch (WebException failure)
            {
                response = failure.Response as HttpWebResponse;
                if (response == null) return null;
            }
            using (response)
            {
                if (response.Headers["x-essaynauts-proof"] != Sign("proof " + nonce)) return null;
                Reply reply = new Reply();
                reply.Status = (int)response.StatusCode;
                return reply;
            }
        }
    }

    /// <summary>Keeps the last two megabytes of diagnostics. Holds codes and timings, never writing.</summary>
    sealed class Log
    {
        readonly string file;
        readonly object gate = new object();

        public Log(string directory)
        {
            Directory.CreateDirectory(directory);
            file = Path.Combine(directory, "essaynauts.log");
        }

        public void Write(string code)
        {
            Append("{\"at\":\"" + DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ") + "\",\"event\":\"" + code + "\"}");
        }

        public void Server(string line)
        {
            if (line != null && line.StartsWith("{\"at\":")) Append(line);
        }

        /// <summary>Error text can quote a document, so keep only the kind of error.</summary>
        public void ServerError(string line)
        {
            Match kind = Regex.Match(line ?? "", @"^\W*(?:Uncaught )?([A-Za-z]{1,40}Error)\b|\bcode: '([A-Z_]{1,40})'");
            if (kind.Success) Write("server_error_" + (kind.Groups[1].Success ? kind.Groups[1].Value : kind.Groups[2].Value));
        }

        void Append(string line)
        {
            lock (gate)
            {
                try
                {
                    FileInfo current = new FileInfo(file);
                    if (current.Exists && current.Length > 1024 * 1024)
                    {
                        File.Delete(file + ".old");
                        File.Move(file, file + ".old");
                    }
                    File.AppendAllText(file, line + Environment.NewLine);
                }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
        }
    }

    /// <summary>The tray icon, its menu, the windows and the conversation with the reader.</summary>
    sealed class Tray : ApplicationContext, IWindowOwner
    {
        readonly Server server;
        readonly string data;
        readonly NotifyIcon icon = new NotifyIcon();
        readonly Control ui = new Control();
        readonly ContextMenuStrip menu = new ContextMenuStrip();
        readonly RegisteredWaitHandle openWait;
        readonly RegisteredWaitHandle quitWait;
        bool ready;
        bool busy;
        bool quitWhenStarted;
        readonly List<Window> windows = new List<Window>();
        /// <summary>False when this computer cannot show a window, so pages open in the default browser.</summary>
        bool useWindow;
        /// <summary>Counts server starts. Each start forgets every earlier sign-in.</summary>
        int session;

        /// <summary>Someone asked for a page while the server was starting or stopping.</summary>
        public bool OpenRequested { get; private set; }

        public Tray(Server server, string data, WaitHandle openAgain, WaitHandle quitRequest)
        {
            this.server = server;
            this.data = data;
            useWindow = (!Trace.Active || Checks.WindowPort != null) && Engine.Available();
            if (!useWindow) server.Note("window_unavailable");
            ui.CreateControl();
            IntPtr handle = ui.Handle;
            Add("&Open Essaynauts", delegate { Open("/"); }).Font = new Font(menu.Font, FontStyle.Bold);
            Add("Open &data folder", delegate { OpenDataFolder(); });
            Add("&New essay", delegate { Open("/essays/new"); });
            Add("&Settings", delegate { Open("/settings"); });
            Add("Check for &updates", delegate { ExplainUpdates(); });
            menu.Items.Add(new ToolStripSeparator());
            Add("&Quit Essaynauts", delegate { Quit(); });
            icon.Icon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location);
            icon.Text = "Essaynauts is starting";
            icon.ContextMenuStrip = menu;
            icon.MouseClick += delegate(object sender, MouseEventArgs click) { if (click.Button == MouseButtons.Left) Open("/"); };
            icon.Visible = true;
            server.Ended += delegate { OnUi(ServerEnded); };
            SystemEvents.SessionEnding += WindowsIsClosing;
            openWait = ThreadPool.RegisterWaitForSingleObject(openAgain, delegate { OnUi(delegate { Open("/"); }); }, null, -1, false);
            quitWait = ThreadPool.RegisterWaitForSingleObject(quitRequest, delegate { OnUi(Quit); }, null, -1, false);
            StartServer(true);
        }

        ToolStripItem Add(string text, EventHandler action)
        {
            return menu.Items.Add(text, null, action);
        }

        void OnUi(Action action)
        {
            if (ui.IsHandleCreated && !ui.IsDisposed) ui.BeginInvoke(action);
        }

        void StartServer(bool openWhenReady)
        {
            ready = false;
            busy = true;
            Background(server.Start, delegate(string problem)
            {
                busy = false;
                if (quitWhenStarted) { quitWhenStarted = false; Quit(); return; }
                if (problem == null && !server.Running) { ServerEnded(); return; }
                if (problem == null)
                {
                    ready = true;
                    session++;
                    icon.Text = "Essaynauts";
                    if (openWhenReady) Open("/");
                }
                else if (Ask(problem + "\n\nTry again?", "Essaynauts did not start", MessageBoxButtons.RetryCancel) == DialogResult.Retry) StartServer(openWhenReady);
                else LeaveUnlessHeld();
            });
        }

        /// <summary>Run slow work away from the menu, then return to it with the result.</summary>
        void Background<T>(Func<T> work, Action<T> done)
        {
            ThreadPool.QueueUserWorkItem(delegate
            {
                T result = work();
                OnUi(delegate { done(result); });
            });
        }

        void Open(string page)
        {
            if (!ready && !busy && !server.Running)
            {
                // The reader kept the window open after the server stopped.
                StartServer(true);
                return;
            }
            if (!ready)
            {
                OpenRequested = true;
                return;
            }
            OpenRequested = false;
            if (!useWindow) { Show(server.Address(page), "browser"); return; }
            Window open = windows.FindLast(delegate(Window window) { return window.Session == session; });
            if (open == null) OpenWindow(page, delegate { return server.Address(page); });
            else if (page == "/") open.Return();
            else open.Follow(page, delegate { if (ready) OpenWindow(page, delegate { return server.Address(page); }); });
            if (open != null && Trace.Active) Trace.Write("window", "returned " + page);
        }

        /// <summary>
        /// Windows from before a restart stay open. They may hold unsaved text, and they reconnect when a new window
        /// signs in at the same address.
        /// </summary>
        void OpenWindow(string page, Func<string> address)
        {
            Window window = new Window(this, icon.Icon, session, server.Port, page);
            windows.Add(window);
            // Keep the window the reader used last at the end, so the tray returns to it.
            window.Activated += delegate { if (windows.Remove(window)) windows.Add(window); };
            window.FormClosed += delegate
            {
                windows.Remove(window);
                // Two windows can close together, each expecting the other to stay.
                if (windows.Count == 0 && !window.Finished) Quit();
            };
            window.Begin(Path.Combine(Path.GetDirectoryName(data), "window"), address);
        }

        public bool Serves(int port)
        {
            return server.Serves(port);
        }

        public void Note(string code)
        {
            server.Note(code);
        }

        public bool MayCloseAlone(Window window)
        {
            return windows.Exists(delegate(Window other) { return other != window && !other.Leaving; });
        }

        public void QuitFromWindow()
        {
            Quit();
        }

        public void OpenWebsite(string address)
        {
            Show(address, "browser");
        }

        public void OpenBeside(Window window, string address)
        {
            if (ready && window.Session == session) OpenWindow("/", delegate { return address; });
        }

        public void WindowReady(Window window)
        {
            if (Trace.Active) Trace.Write("window", "opened");
        }

        public void WindowFailed(Window window, string page)
        {
            server.Note("window_failed");
            useWindow = false;
            window.Finish();
            if (ready) Open(page);
        }

        public void WindowLate(Window window, string page)
        {
            server.Note("window_late");
            window.Finish();
            // A server that is still starting opens its own window.
            if (ready) Open(page);
        }

        /// <summary>The page is gone, with anything it had not saved. Offer a fresh one.</summary>
        public void PageStopped(Window window, bool engineEnded)
        {
            if (!windows.Contains(window)) return;
            server.Note(engineEnded ? "window_engine_ended" : "window_page_ended");
            List<Window> lost = engineEnded ? new List<Window>(windows) : new List<Window> { window };
            if (engineEnded) Engine.Reset();
            foreach (Window item in lost) item.Finish();
            Ask("The Essaynauts window stopped unexpectedly. Saves that were confirmed are still on this device.\n\nEssaynauts will open it again.",
                "Essaynauts", MessageBoxButtons.OK);
            // The reader or an installer may have asked to quit while the message was open.
            if (ready) Open("/");
        }

        void OpenDataFolder()
        {
            Show(data, "folder");
        }

        void Show(string target, string kind)
        {
            if (Trace.Active) { Trace.Write(kind, target); return; }
            try { Process.Start(new ProcessStartInfo(target) { UseShellExecute = true }); }
            catch (Exception)
            {
                Ask(kind == "browser"
                    ? "Windows could not open your default browser. Choose a default browser in Windows Settings, then use Open Essaynauts from the tray."
                    : "Windows could not open the data folder.", "Essaynauts", MessageBoxButtons.OK);
            }
        }

        void ExplainUpdates()
        {
            Ask("You have Essaynauts " + Application.ProductVersion + ".\n\nEssaynauts does not check the internet for updates. To update, run a newer installer. It keeps your library and copies it before any change to its format.",
                "Check for updates", MessageBoxButtons.OK);
        }

        void ServerEnded()
        {
            if (busy) return;
            ready = false;
            icon.Text = "Essaynauts has stopped";
            busy = true;
            DialogResult answer = Ask("Essaynauts stopped unexpectedly. Saves that were confirmed are still on this device.\n\nStart it again?",
                "Essaynauts stopped", MessageBoxButtons.RetryCancel);
            busy = false;
            quitWhenStarted = false;
            if (answer == DialogResult.Retry) StartServer(true);
            else LeaveUnlessHeld();
        }

        async void Quit()
        {
            // Stopping a server that is still opening its library could interrupt an upgrade, so wait for it.
            if (busy) { quitWhenStarted = true; return; }
            busy = true;
            ready = false;
            OpenRequested = false;
            icon.Text = "Essaynauts is closing";
            Window held = await FindUnsaved();
            if (held != null) { Refuse(held, StopResult.Busy); return; }
            StopResult result = await Task.Run(new Func<StopResult>(server.Stop));
            if (result != StopResult.Stopped) { Refuse(null, result); return; }
            // The windows stayed usable while the server stopped. Ask again, without waiting for saves that can no longer happen.
            held = await FindUnsaved(false);
            if (held != null) Refuse(held, StopResult.Busy);
            else Leave();
        }

        /// <summary>
        /// Ask every page itself. A restarted server knows nothing about writing in the windows that were already open.
        /// Essays save on their own, so allow them a moment.
        /// </summary>
        async Task<Window> FindUnsaved(bool wait = true)
        {
            for (DateTime end = DateTime.UtcNow.AddSeconds(wait ? 8 : 0); ; await Task.Delay(200))
            {
                Window held = null;
                foreach (Window window in new List<Window>(windows))
                    if (await window.HoldsWriting()) held = window;
                if (held == null || !server.Running || DateTime.UtcNow > end) return held;
            }
        }

        /// <summary>Leave after the server has stopped, unless a window still holds writing.</summary>
        async void LeaveUnlessHeld()
        {
            busy = true;
            Window held = await FindUnsaved();
            if (held == null) Leave();
            else Refuse(held, StopResult.Busy);
        }

        /// <summary>Let the reader return to writing that is not saved, try again or give it up.</summary>
        void Refuse(Window held, StopResult reason)
        {
            bool wasRunning = server.Running;
            string problem = reason != StopResult.Busy ? "Essaynauts is not answering."
                : wasRunning ? "Some writing is not saved yet. Return to Essaynauts to finish or export it."
                : "Essaynauts has stopped, and some writing in its window is not saved. Try again to start it, or return to copy your writing.";
            DialogResult answer = AskBeforeLosing(problem);
            busy = false;
            quitWhenStarted = false;
            if (answer == DialogResult.Ignore) { server.Kill(); Leave(); return; }
            if (!server.Running)
            {
                icon.Text = "Essaynauts has stopped";
                if (answer == DialogResult.Retry) StartServer(true);
                else if (wasRunning) ServerEnded();
                else if (held != null && windows.Contains(held)) held.Return();
                return;
            }
            ready = true;
            icon.Text = "Essaynauts";
            if (answer == DialogResult.Retry) Quit();
            else if (held != null && windows.Contains(held)) held.Return();
            else Open("/");
        }

        /// <summary>
        /// Hold sign-out while writing is unsaved. Windows then names Essaynauts and lets the reader sign out anyway.
        /// Another program can also cancel sign-out, so report the stop if this launcher is still here.
        /// </summary>
        void WindowsIsClosing(object sender, SessionEndingEventArgs e)
        {
            if (busy)
            {
                // A question or a restart is under way. Leave the server to it and protect the windows.
                Window waiting = Await(FindUnsaved(false));
                if (waiting == null) return;
                e.Cancel = true;
                server.Note("signout_held");
                if (Trace.Active) Trace.Write("signout", "held");
                return;
            }
            busy = true;
            ready = false;
            // Pages need this thread to finish their saves, so keep it working while waiting.
            Window held = Await(FindUnsaved());
            StopResult result = held != null ? StopResult.Busy : Await(Task.Run(new Func<StopResult>(server.Stop)));
            // Writing typed while the server stopped is not known to anyone else.
            if (result == StopResult.Stopped) held = Await(FindUnsaved(false));
            busy = false;
            if (result != StopResult.Stopped || held != null)
            {
                ready = server.Running;
                if (!ready && result != StopResult.Stopped) OnUi(ServerEnded);
                if (result == StopResult.NoAnswer) return;
                e.Cancel = true;
                server.Note("signout_held");
                if (Trace.Active) Trace.Write("signout", "held");
                if (held != null && windows.Contains(held)) held.Return();
                if (result != StopResult.Stopped) return;
            }
            System.Windows.Forms.Timer later = new System.Windows.Forms.Timer();
            later.Interval = 30000;
            later.Tick += delegate { later.Dispose(); if (!busy && !server.Running) { icon.Text = "Essaynauts"; StartServer(windows.Count > 0); } };
            later.Start();
        }

        static T Await<T>(Task<T> work)
        {
            while (!work.IsCompleted) { Application.DoEvents(); Thread.Sleep(10); }
            return work.Result;
        }

        DialogResult Ask(string text, string title, MessageBoxButtons buttons)
        {
            if (Trace.Active)
            {
                Trace.Write("dialog", title + ": " + text);
                if (buttons == MessageBoxButtons.OK) return DialogResult.OK;
                if (Checks.RetryFile == null) return DialogResult.Cancel;
                while (!File.Exists(Checks.RetryFile)) { Application.DoEvents(); Thread.Sleep(20); }
                File.Delete(Checks.RetryFile);
                return DialogResult.Retry;
            }
            return MessageBox.Show(text, title, buttons, MessageBoxIcon.Information, MessageBoxDefaultButton.Button1);
        }

        /// <summary>Escape and the default button both return to the writing.</summary>
        DialogResult AskBeforeLosing(string problem)
        {
            const string title = "Essaynauts is still open";
            string text = problem + "\n\nClosing now keeps only the saves that were confirmed.";
            if (Trace.Active) { Trace.Write("dialog", title + ": " + text); return DialogResult.Cancel; }
            using (Form form = new Form())
            {
                form.Text = title;
                form.Icon = icon.Icon;
                form.Font = SystemFonts.MessageBoxFont;
                form.AutoScaleMode = AutoScaleMode.Font;
                form.FormBorderStyle = FormBorderStyle.FixedDialog;
                form.MaximizeBox = form.MinimizeBox = false;
                form.StartPosition = FormStartPosition.CenterScreen;
                form.TopMost = true;
                form.AutoSize = true;
                form.AutoSizeMode = AutoSizeMode.GrowAndShrink;
                form.Padding = new Padding(16);
                form.AccessibleDescription = text;
                FlowLayoutPanel column = new FlowLayoutPanel();
                column.FlowDirection = FlowDirection.TopDown;
                column.AutoSize = true;
                Label message = new Label();
                message.Text = text;
                message.AutoSize = true;
                message.MaximumSize = new Size(form.Font.Height * 28, 0);
                message.Margin = new Padding(0, 0, 0, 16);
                column.Controls.Add(message);
                FlowLayoutPanel row = new FlowLayoutPanel();
                row.AutoSize = true;
                row.WrapContents = false;
                Button back = Choice("&Return to Essaynauts", DialogResult.Cancel);
                row.Controls.Add(back);
                row.Controls.Add(Choice("&Try again", DialogResult.Retry));
                row.Controls.Add(Choice("&Close without saving", DialogResult.Ignore));
                column.Controls.Add(row);
                form.Controls.Add(column);
                form.AcceptButton = form.CancelButton = back;
                form.Shown += delegate { form.Activate(); };
                return form.ShowDialog();
            }
        }

        static Button Choice(string text, DialogResult result)
        {
            Button button = new Button();
            button.Text = text;
            button.DialogResult = result;
            button.AutoSize = true;
            button.Padding = new Padding(8, 4, 8, 4);
            return button;
        }

        void Leave()
        {
            SystemEvents.SessionEnding -= WindowsIsClosing;
            openWait.Unregister(null);
            quitWait.Unregister(null);
            foreach (Window window in new List<Window>(windows)) window.Finish();
            icon.Visible = false;
            icon.Dispose();
            ExitThread();
        }
    }

    /// <summary>Windows ends every process in this job when the launcher's last handle closes.</summary>
    sealed class ProcessJob
    {
        readonly IntPtr handle;

        public ProcessJob()
        {
            handle = CreateJobObject(IntPtr.Zero, null);
            ExtendedLimits limits = new ExtendedLimits();
            limits.Basic.LimitFlags = 0x2000;
            int size = Marshal.SizeOf(typeof(ExtendedLimits));
            IntPtr memory = Marshal.AllocHGlobal(size);
            try
            {
                Marshal.StructureToPtr(limits, memory, false);
                SetInformationJobObject(handle, 9, memory, (uint)size);
            }
            finally { Marshal.FreeHGlobal(memory); }
        }

        public void Add(Process process)
        {
            AssignProcessToJobObject(handle, process.Handle);
        }

        [StructLayout(LayoutKind.Sequential)]
        struct BasicLimits
        {
            public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass, SchedulingClass;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct ExtendedLimits
        {
            public BasicLimits Basic;
            public ulong ReadOperations, WriteOperations, OtherOperations, ReadBytes, WriteBytes, OtherBytes;
            public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemory, PeakJobMemory;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        static extern IntPtr CreateJobObject(IntPtr attributes, string name);
        [DllImport("kernel32.dll")]
        static extern bool SetInformationJobObject(IntPtr job, int kind, IntPtr info, uint length);
        [DllImport("kernel32.dll")]
        static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    }
}
