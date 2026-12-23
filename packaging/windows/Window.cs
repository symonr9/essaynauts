// The Essaynauts window: shows the local application with the WebView2 engine that Windows keeps up to date.
// Written for the C# 5 compiler that ships with Windows.
using System;
using System.Collections;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Essaynauts
{
    /// <summary>Finds and starts the engine that draws every window.</summary>
    static class Engine
    {
        static string folder;
        static Task<CoreWebView2Environment> started;

        /// <summary>Load the engine's libraries from this version's folder. Call before any other use of them.</summary>
        public static void Locate(string install)
        {
            folder = Path.Combine(install, "versions", Application.ProductVersion, "window");
            AppDomain.CurrentDomain.AssemblyResolve += delegate(object sender, ResolveEventArgs wanted)
            {
                string name = new AssemblyName(wanted.Name).Name;
                if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms") return null;
                string file = Path.Combine(folder, name + ".dll");
                return File.Exists(file) ? Assembly.LoadFrom(file) : null;
            };
            // These variables can swap the engine or open it to other programs.
            foreach (DictionaryEntry entry in Environment.GetEnvironmentVariables())
            {
                string name = (string)entry.Key;
                if (name.StartsWith("WEBVIEW2_", StringComparison.OrdinalIgnoreCase)) Environment.SetEnvironmentVariable(name, null);
            }
        }

        /// <summary>False when Windows has no WebView2 runtime. The default browser is used instead.</summary>
        public static bool Available()
        {
            try { return Find(); }
            catch (Exception) { return false; }
        }

        /// <summary>Separate, so a missing library fails inside the caller's try.</summary>
        [MethodImpl(MethodImplOptions.NoInlining)]
        static bool Find()
        {
            foreach (string name in new[] { "Microsoft.Web.WebView2.Core.dll", "Microsoft.Web.WebView2.WinForms.dll", "WebView2Loader.dll" })
                if (!File.Exists(Path.Combine(folder, name))) return false;
            CoreWebView2Environment.SetLoaderDllFolderPath(folder);
            return !string.IsNullOrEmpty(CoreWebView2Environment.GetAvailableBrowserVersionString());
        }

        /// <summary>
        /// Every start gets an empty profile, so no copy of a page outlives the next start. Nothing lasting is kept here.
        /// The library holds it.
        /// </summary>
        public static Task<CoreWebView2Environment> Start(string profiles)
        {
            if (started == null || started.IsFaulted)
            {
                string profile = Path.Combine(profiles, Hash.Random(8));
                Directory.CreateDirectory(profile);
                Task.Run(delegate { RemoveOthers(profiles, profile); });
                // The window shows only this device's pages. The engine's own services would still contact Microsoft, so
                // every other address fails to resolve. verify.mjs samples its connections.
                string arguments = "--disable-background-networking --disable-component-update --disable-domain-reliability --no-pings"
                    + " --no-proxy-server --host-resolver-rules=\"MAP * ~NOTFOUND , EXCLUDE 127.0.0.1\""
                    // The engine's main process also looks up the reader's Microsoft account through the Windows sign-in
                    // library, which ignores the rule above. No single one of these switches stops that. They are
                    // undocumented, so run the installed checks after each engine update.
                    + " --disable-features=msLoadOneAuthInBackground,msLazyLoadOneAuthInWebView,msOneAuthWAM,msForceOneAuthWAM,msOneAuthIDHRD";
                if (!string.IsNullOrEmpty(Checks.WindowPort)) arguments += " --remote-debugging-port=" + Checks.WindowPort;
                CoreWebView2EnvironmentOptions options = new CoreWebView2EnvironmentOptions(arguments);
                options.IsCustomCrashReportingEnabled = true;
                options.EnableTrackingPrevention = false;
                started = CoreWebView2Environment.CreateAsync(null, profile, options);
            }
            return started;
        }

        /// <summary>Remove earlier profiles. An engine that is still closing keeps its files until the next start.</summary>
        static void RemoveOthers(string profiles, string current)
        {
            foreach (string folder in Directory.GetDirectories(profiles))
            {
                if (folder == current) continue;
                try { Directory.Delete(folder, true); }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
        }

        /// <summary>Forget an engine that ended, so the next window starts another.</summary>
        public static void Reset()
        {
            started = null;
        }
    }

    /// <summary>What a window needs from the launcher.</summary>
    interface IWindowOwner
    {
        /// <summary>True while the verified server is running at this port.</summary>
        bool Serves(int port);
        /// <summary>The reader asked to close a window. Returns true when it may close without quitting.</summary>
        bool MayCloseAlone(Window window);
        void QuitFromWindow();
        void OpenWebsite(string address);
        void OpenBeside(Window window, string address);
        void WindowReady(Window window);
        void WindowFailed(Window window, string page);
        /// <summary>The server restarted before the window could sign in.</summary>
        void WindowLate(Window window, string page);
        void Note(string code);
        void PageStopped(Window window, bool engineEnded);
    }

    /// <summary>One window. It shows pages from one verified server and nothing else.</summary>
    sealed class Window : Form
    {
        readonly IWindowOwner owner;
        readonly Uri origin;
        readonly string page;
        readonly WebView2 view = new WebView2();
        bool mayClose;
        bool leavingPage;

        /// <summary>The server start this window signed in to.</summary>
        public int Session { get; private set; }

        /// <summary>The page is closing and holds nothing unsaved, so this window no longer counts as open.</summary>
        public bool Leaving { get; private set; }

        /// <summary>The launcher closed this window, not the reader.</summary>
        public bool Finished { get; private set; }

        public Window(IWindowOwner owner, Icon icon, int session, int port, string page)
        {
            this.owner = owner;
            this.page = page;
            Session = session;
            origin = new Uri("http://127.0.0.1:" + port + "/");
            Text = "Essaynauts";
            Icon = icon;
            BackColor = Color.FromArgb(0x14, 0x14, 0x1d);
            AutoScaleMode = AutoScaleMode.None;
            StartPosition = FormStartPosition.CenterScreen;
            Rectangle room = Screen.FromPoint(Cursor.Position).WorkingArea;
            float scale;
            using (Graphics screen = Graphics.FromHwnd(IntPtr.Zero)) scale = screen.DpiX / 96f;
            MinimumSize = new Size(Math.Min((int)(400 * scale), room.Width), Math.Min((int)(400 * scale), room.Height));
            Size = new Size(Math.Min((int)(1280 * scale), room.Width), Math.Min((int)(860 * scale), room.Height));
            view.Dock = DockStyle.Fill;
            view.DefaultBackgroundColor = BackColor;
            Controls.Add(view);
        }

        /// <summary>Show the window and open the address. The address is made late because it expires.</summary>
        public async void Begin(string profile, Func<string> address)
        {
            try
            {
                Show();
                Activate();
                CoreWebView2Environment engine = await Engine.Start(profile);
                await view.EnsureCoreWebView2Async(engine);
                if (IsDisposed) return;
                Prepare(view.CoreWebView2);
                if (!owner.Serves(origin.Port)) { owner.WindowLate(this, page); return; }
                view.CoreWebView2.Navigate(address());
            }
            catch (Exception)
            {
                if (!IsDisposed) owner.WindowFailed(this, page);
            }
        }

        void Prepare(CoreWebView2 core)
        {
            CoreWebView2Settings settings = core.Settings;
            settings.AreDevToolsEnabled = false;
            settings.AreHostObjectsAllowed = false;
            settings.IsWebMessageEnabled = false;
            settings.IsPasswordAutosaveEnabled = false;
            settings.IsGeneralAutofillEnabled = false;
            settings.IsReputationCheckingRequired = false;
            settings.IsStatusBarEnabled = false;
            core.NavigationStarting += Navigating;
            core.FrameNavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs e) { e.Cancel = true; };
            // Links and saves inside a page are requests, not navigations. Stop those too when another program could answer.
            core.AddWebResourceRequestedFilter("http://127.0.0.1:" + origin.Port + "/*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += delegate(object sender, CoreWebView2WebResourceRequestedEventArgs e)
            {
                if (!owner.Serves(origin.Port)) e.Response = core.Environment.CreateWebResourceResponse(null, 503, "Stopped", "Cache-Control: no-store");
            };
            core.LaunchingExternalUriScheme += delegate(object sender, CoreWebView2LaunchingExternalUriSchemeEventArgs e) { e.Cancel = true; };
            core.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs e)
            {
                e.Handled = true;
                if (!e.IsUserInitiated) return;
                string wanted = e.Uri;
                Later(delegate { if (IsOurs(wanted)) owner.OpenBeside(this, wanted); else Website(wanted); });
            };
            core.PermissionRequested += delegate(object sender, CoreWebView2PermissionRequestedEventArgs e)
            {
                // Paste cover reads a copied picture. Only our own page may ask, and only from a press.
                bool wanted = e.PermissionKind == CoreWebView2PermissionKind.ClipboardRead && e.IsUserInitiated && IsOurs(e.Uri);
                e.State = wanted ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
                e.SavesInProfile = false;
            };
            core.NavigationCompleted += delegate(object sender, CoreWebView2NavigationCompletedEventArgs e)
            {
                if (leavingPage && core.Source == "about:blank") { mayClose = true; Later(Close); return; }
                if (!e.IsSuccess && e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled) owner.Note("window_page_failed");
                // The sign-in page moves on by itself. Report the page the reader asked for.
                if (e.IsSuccess && IsOurs(core.Source) && new Uri(core.Source).AbsolutePath != "/open") { view.Focus(); owner.WindowReady(this); }
            };
            core.ProcessFailed += delegate(object sender, CoreWebView2ProcessFailedEventArgs e)
            {
                bool engineEnded = e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited;
                if (engineEnded || e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
                    Later(delegate { owner.PageStopped(this, engineEnded); });
            };
        }

        void Navigating(object sender, CoreWebView2NavigationStartingEventArgs e)
        {
            if (leavingPage && e.Uri == "about:blank") return;
            string wanted = e.Uri;
            bool ours = IsOurs(wanted);
            // After the server ends or moves, another program could answer at this address. Stay on the page instead.
            if (ours && owner.Serves(origin.Port)) return;
            e.Cancel = true;
            if (ours) owner.Note("window_page_blocked");
            else if (e.IsUserInitiated && !e.IsRedirected) Later(delegate { Website(wanted); });
        }

        bool IsOurs(string address)
        {
            Uri uri;
            return Uri.TryCreate(address, UriKind.Absolute, out uri) && uri.Scheme == origin.Scheme
                && uri.Host == origin.Host && uri.Port == origin.Port && uri.UserInfo.Length == 0;
        }

        /// <summary>Hand only web addresses to Windows. Other kinds could start a program.</summary>
        void Website(string address)
        {
            Uri uri;
            // A sign-in address belongs to a window and never leaves it.
            if (Uri.TryCreate(address, UriKind.Absolute, out uri) && !(uri.IsLoopback && uri.AbsolutePath.StartsWith("/open", StringComparison.OrdinalIgnoreCase)) && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps))
                owner.OpenWebsite(uri.AbsoluteUri);
        }

        void Later(Action action)
        {
            if (IsHandleCreated && !IsDisposed) BeginInvoke(action);
        }

        /// <summary>Return to this window without touching its page.</summary>
        public void Return()
        {
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            Show();
            Activate();
            view.Focus();
        }

        /// <summary>
        /// Press the page's own link, which saves open writing and keeps unsaved forms. A page without that link stays
        /// as it is and the new page opens beside it.
        /// </summary>
        public async void Follow(string path, Action beside)
        {
            bool followed = false;
            try
            {
                if (view.CoreWebView2 != null)
                    followed = await view.CoreWebView2.ExecuteScriptAsync("(() => { const a = document.querySelector('nav a[href=\"" + path
                        + "\"]'); if (a) a.click(); return !!a; })()") == "true";
            }
            catch (Exception) { }
            if (followed && !IsDisposed) Return();
            else beside();
        }

        /// <summary>
        /// Ask the page whether closing it would lose writing. Pages already answer this before they unload, so this
        /// raises the same event without leaving. A page that does not reply in time may hold some.
        /// </summary>
        public async Task<bool> HoldsWriting()
        {
            try
            {
                if (IsDisposed || view.CoreWebView2 == null) return false;
                Task<string> answer = view.CoreWebView2.ExecuteScriptAsync(
                    "!window.dispatchEvent(new Event('beforeunload', { cancelable: true }))");
                if (await Task.WhenAny(answer, Task.Delay(3000)) != answer) return true;
                return answer.Result == "true";
            }
            catch (Exception) { return false; }
        }

        /// <summary>Close without asking. The launcher has already settled what happens to open writing.</summary>
        public void Finish()
        {
            mayClose = Finished = true;
            Close();
            Dispose();
        }

        /// <summary>
        /// True only while Windows asks whether it may end the session. WinForms keeps reporting a shutdown after a sign-out
        /// that was cancelled, so a later close from another program would otherwise skip every question.
        /// </summary>
        bool endingSession;

        protected override void WndProc(ref Message m)
        {
            const int QueryEndSession = 0x11, EndSession = 0x16;
            if (m.Msg != QueryEndSession && !(m.Msg == EndSession && m.WParam != IntPtr.Zero)) { base.WndProc(ref m); return; }
            // The launcher holds sign-out when writing is unsaved, so the window itself agrees.
            endingSession = true;
            try { base.WndProc(ref m); }
            finally { endingSession = false; }
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            base.OnFormClosing(e);
            if (mayClose || endingSession) return;
            e.Cancel = true;
            if (!owner.MayCloseAlone(this)) { owner.QuitFromWindow(); return; }
            if (view.CoreWebView2 == null) { mayClose = true; Later(Close); return; }
            LeavePage();
        }

        /// <summary>Leaving the page lets it warn about unsaved writing. The window closes once the page has gone.</summary>
        async void LeavePage()
        {
            Leaving = !await HoldsWriting();
            if (IsDisposed || view.CoreWebView2 == null) return;
            leavingPage = true;
            view.CoreWebView2.Navigate("about:blank");
        }
    }
}
