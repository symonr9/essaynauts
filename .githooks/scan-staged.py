"""Check staged Git blobs without printing their contents."""

import re
import subprocess
import sys
from pathlib import PurePosixPath


PRIVATE_FILE_NAMES = frozenset({
    ".envrc", ".netrc", "_netrc", ".pypirc", "id_rsa", "id_dsa", "id_ecdsa", "id_ed25519",
})
PRIVATE_FILE_SUFFIXES = frozenset({".pem", ".key", ".p12", ".pfx", ".jks", ".keystore"})
CONFIG_SUFFIXES = frozenset({".cfg", ".conf", ".ini", ".json", ".properties", ".toml", ".yaml", ".yml"})
SIGNATURES = {
    "private key": re.compile(r"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----"),
    "provider credential": re.compile(
        r"\b(?:(?:AKIA|ASIA)[A-Z0-9]{16}|gh[pousr]_[A-Za-z0-9]{30,}|"
        r"github_pat_[A-Za-z0-9_]{30,}|glpat-[A-Za-z0-9_-]{16,}|"
        r"sk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}|"
        r"AIza[A-Za-z0-9_-]{35}|xox[baprs]-[A-Za-z0-9-]{10,}|"
        r"(?:sk|rk)_live_[A-Za-z0-9]{12,}|sb_secret_[A-Za-z0-9_-]{12,}|"
        r"npm_[A-Za-z0-9]{30,}|hf_[A-Za-z0-9]{22,})\b"
    ),
    "JWT-like credential": re.compile(
        r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{10,}\b"
    ),
    "credentials in URL": re.compile(
        r"\b(?:https?|postgres(?:ql)?|mysql|redis|mongodb(?:\+srv)?)://"
        r"[^\s/:@<>]+:[^\s/@<>]+@", re.IGNORECASE
    ),
    "signed or credential-bearing URL": re.compile(
        r"[?&](?:api[_-]?key|password|secret|token|access_token|sig|signature|x-amz-signature)="
        r"[A-Za-z0-9%_.+/-]{8,}", re.IGNORECASE
    ),
    "bearer credential": re.compile(r"\bBearer\s+[A-Za-z0-9_+./=-]{20,}", re.IGNORECASE),
    "conversation link": re.compile(
        r"\b(?:chatgpt\.com/(?:c|share|g/[^/\s]+/c)/|"
        r"chat\.openai\.com/(?:c|share)/|claude\.ai/(?:chat|share)/|"
        r"gemini\.google\.com/(?:app|share)/)[A-Za-z0-9_-]{8,}", re.IGNORECASE
    ),
}
SECRET_NAME = (
    r"[\w-]*(?:api[_-]?key|client[_-]?secret|private[_-]?key|password|"
    r"secret(?:[_-]?(?:access[_-]?key|key))?|(?:[A-Za-z0-9]+[_-])?token|database[_-]?url)"
)
QUOTED_SECRET = re.compile(
    rf"(?<![\w-])[\"']?{SECRET_NAME}[\"']?\s*[:=]\s*(?:\"([^\"]+)\"|'([^']+)')",
    re.IGNORECASE,
)
UNQUOTED_SECRET = re.compile(
    rf"(?<![\w-])[\"']?{SECRET_NAME}[\"']?\s*[:=]\s*([^\s\"'#;,\[\]]+)", re.IGNORECASE
)
ENV_ASSIGNMENT = re.compile(r"\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*")
PLACEHOLDER = re.compile(
    r"(?:REPLACE_ME|REPLACE_ME_[A-Z0-9_]+|YOUR_[A-Z0-9_]+|REDACTED|<REDACTED>|<PLACEHOLDER>)"
)
ENV_REFERENCE = re.compile(r"\$\{[A-Za-z_][A-Za-z0-9_]*\}")
CHAT_ROLE = re.compile(r"^\s*(?:#{1,6}\s+)?(user|assistant)(?:\s*:|\s*$)", re.IGNORECASE)
EXPORT_ROLE = re.compile(r'"role"\s*:\s*"(user|assistant)"', re.IGNORECASE)


def git_output(*args: str) -> bytes:
    return subprocess.run(
        ["git", *args], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=True
    ).stdout


def staged_blobs():
    changes = git_output(
        "diff", "--cached", "--raw", "-z", "--no-abbrev", "--no-renames",
        "--no-ext-diff", "--no-textconv", "--diff-filter=ACMT", "--",
    ).split(b"\0")
    for header, raw_path in zip(changes[0:-1:2], changes[1::2], strict=True):
        _, mode, _, blob_id, _ = header.split()
        yield PurePosixPath(raw_path.decode("utf-8", "surrogateescape")), mode, blob_id.decode("ascii")


def path_issue(path: PurePosixPath) -> str | None:
    parts = tuple(part.casefold() for part in path.parts)
    name = parts[-1]
    if parts[:2] == ("brainstorming", "sources"):
        return "private conversation source"
    if parts[0] == "brainstorming":
        return "private planning material"
    if parts[0] == "prototype":
        return "private design material"
    if name != ".env.example" and (
        name.endswith(".env") or name.startswith(".env.") or name in PRIVATE_FILE_NAMES
        or (name.startswith(".env") and name.endswith(".local"))
        or path.suffix.casefold() in PRIVATE_FILE_SUFFIXES or parts[-2:] == (".aws", "credentials")
    ):
        return "private environment or credential file"
    return private_path_text_issue(path)


def signature_issue(text: str) -> str | None:
    return next((label for label, pattern in SIGNATURES.items() if pattern.search(text)), None)


def is_placeholder(value: str) -> bool:
    value = value.strip().strip("\"'")
    return not value or PLACEHOLDER.fullmatch(value) is not None or ENV_REFERENCE.fullmatch(value) is not None


def private_path_text_issue(path: PurePosixPath) -> str | None:
    text = str(path)
    return signature_issue(text) or next(
        ("literal secret-like filename" for match in UNQUOTED_SECRET.finditer(text) if not is_placeholder(match[1])),
        None,
    )


def content_issue(blob: bytes, path: PurePosixPath) -> tuple[int, str] | None:
    if blob.startswith((b"\xff\xfe\x00\x00", b"\x00\x00\xfe\xff")):
        encoding = "utf-32"
    elif blob.startswith((b"\xff\xfe", b"\xfe\xff")):
        encoding = "utf-16"
    else:
        encoding = "utf-8-sig"
    name = path.name.casefold()
    is_env_example = name == ".env.example"
    is_config = path.suffix.casefold() in CONFIG_SUFFIXES or name == ".npmrc"
    roles = set()
    errors = "strict" if is_env_example else "replace"
    for line_number, line in enumerate(blob.decode(encoding, errors).splitlines(), 1):
        issue = signature_issue(line)
        if issue:
            return line_number, issue
        assignment = ENV_ASSIGNMENT.fullmatch(line)
        if is_env_example and line.strip() and not line.lstrip().startswith("#"):
            if assignment is None or not is_placeholder(assignment[2]):
                return line_number, "environment template must use empty values or placeholders"
        if assignment and re.fullmatch(SECRET_NAME, assignment[1], re.IGNORECASE):
            value = assignment[2]
            if len(value) >= 8 and not is_placeholder(value) and not re.search(r"[\s()]", value):
                return line_number, "literal secret-like assignment"
        if is_config:
            for match in UNQUOTED_SECRET.finditer(line):
                if match[1].casefold() not in {"null", "true", "false"} and not is_placeholder(match[1]):
                    return line_number, "literal secret-like assignment"
        for match in QUOTED_SECRET.finditer(line):
            value = match[1] or match[2]
            if not is_placeholder(value):
                return line_number, "literal secret-like assignment"
        if role := CHAT_ROLE.match(line):
            roles.add(role[1].casefold())
        if path.suffix.casefold() in {".json", ".jsonl"}:
            roles.update(role.casefold() for role in EXPORT_ROLE.findall(line))
        if len(roles) == 2:
            return line_number, "conversation transcript"
    return None


def main() -> int:
    blocked = False
    try:
        for path, mode, blob_id in staged_blobs():
            reason = path_issue(path)
            line_number = None
            if not reason and mode != b"160000":  # Git links contain only a submodule commit ID.
                finding = content_issue(git_output("cat-file", "blob", blob_id), path)
                if finding:
                    line_number, reason = finding
            if reason:
                blocked = True
                display = "[redacted path]" if private_path_text_issue(path) else ascii(str(path))
                location = f"{display}:{line_number}" if line_number else display
                print(f"Essaynauts pre-commit blocked {location} ({reason}).", file=sys.stderr)
    except (OSError, ValueError, subprocess.CalledProcessError):
        print("Essaynauts pre-commit could not inspect the staged files. Commit stopped.", file=sys.stderr)
        return 2

    if blocked:
        print("Keep the flagged content local and stage a safe replacement before retrying.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
