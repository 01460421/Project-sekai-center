// 小工具：介面語言、網址、資料夾、設定檔、只開一個、Win32 呼叫。
using System.Globalization;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;

namespace SekaiCenter;

/// 介面文字（選單、通知區域、對話框）：依系統語言挑繁中／日文／英文。網站本身的語言由網站設定決定。
static class Tx
{
    static readonly string Lang = CultureInfo.CurrentUICulture.Name.ToLowerInvariant();
    public static string L(string zh, string ja, string en) =>
        Lang.StartsWith("ja") ? ja : Lang.StartsWith("zh") ? zh : en;
}

static class Links
{
    public const string Site = "https://project-sekai-center.com";

    /// 本站（含 games. 等子網域：登入、通知 API 都在 games.project-sekai-center.com）
    public static bool IsSiteHost(string? host)
    {
        if (string.IsNullOrEmpty(host)) return false;
        host = host.ToLowerInvariant();
        return host == "project-sekai-center.com" || host.EndsWith(".project-sekai-center.com", StringComparison.Ordinal);
    }

    public static bool IsSite(string? url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var u) && u.Scheme == Uri.UriSchemeHttps && IsSiteHost(u.Host);

    /// 命令列參數 → 要開的網址：sekaicenter://db/songs → https://project-sekai-center.com/db/songs；本站網址照用；其他的不理
    public static string? FromArg(string arg)
    {
        arg = arg.Trim().Trim('"');
        if (!Uri.TryCreate(arg, UriKind.Absolute, out var u)) return null;
        if (u.Scheme.Equals("sekaicenter", StringComparison.OrdinalIgnoreCase))
        {
            var path = (u.Host + u.AbsolutePath).Trim('/');
            if (path.Contains("..")) return null;
            return Site + "/" + path + u.Query;
        }
        return IsSite(arg) ? arg : null;
    }
}

static class Paths
{
    /// %LOCALAPPDATA%\SEKAICenter：WebView2 的資料（登入、設定、離線下載的歌）與 App 設定。
    /// 不放在程式資料夾旁邊，所以更新、重新安裝都不會清掉；解除安裝時會問要不要一起刪。
    public static readonly string Root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SEKAICenter");
    public static readonly string WebData = Path.Combine(Root, "WebView2");
    public static readonly string SettingsFile = Path.Combine(Root, "settings.json");

    /// 使用者的「下載」資料夾（使用者搬過位置也找得到）
    public static string Downloads()
    {
        try
        {
            var id = new Guid("374DE290-123F-4565-9164-39C4925E467B");   // FOLDERID_Downloads
            if (Native.SHGetKnownFolderPath(ref id, 0, IntPtr.Zero, out var p) == 0)
            {
                try { return Marshal.PtrToStringUni(p) ?? Fallback(); } finally { Marshal.FreeCoTaskMem(p); }
            }
        }
        catch (Exception) { }
        return Fallback();
        static string Fallback() => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
    }
}

/// 視窗位置大小、縮放、提示過沒有：存在 %LOCALAPPDATA%\SEKAICenter\settings.json
sealed class Settings
{
    public int X { get; set; } = int.MinValue;
    public int Y { get; set; } = int.MinValue;
    public int W { get; set; } = 1280;
    public int H { get; set; } = 840;
    public bool Maximized { get; set; }
    public double Zoom { get; set; } = 1;
    public bool TrayTipShown { get; set; }

    public static Settings Load()
    {
        try
        {
            if (File.Exists(Paths.SettingsFile))
                return JsonSerializer.Deserialize<Settings>(File.ReadAllText(Paths.SettingsFile)) ?? new Settings();
        }
        catch (Exception) { }
        return new Settings();
    }

    public void Save()
    {
        try
        {
            Directory.CreateDirectory(Paths.Root);
            var tmp = Paths.SettingsFile + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(this));
            File.Move(tmp, Paths.SettingsFile, true);
        }
        catch (Exception) { }
    }
}

/// 只開一個：第一個拿到 mutex、開具名管道等別人送網址過來；之後打開的把網址送過去就結束
sealed class SingleInstance : IDisposable
{
    readonly Mutex mutex;
    readonly string pipe;
    public bool IsFirst { get; }

    public SingleInstance(string name)
    {
        // mutex 用 Local\（每個登入工作階段各一個）；具名管道是全機共用的名字，所以加上使用者名稱
        mutex = new Mutex(true, @"Local\" + name, out var created);
        IsFirst = created;
        var user = new string(Environment.UserName.Select(c => char.IsLetterOrDigit(c) ? c : '_').ToArray());
        pipe = name + "-" + user + "-pipe";
    }

    public void Send(string msg)
    {
        try
        {
            using var c = new NamedPipeClientStream(".", pipe, PipeDirection.Out, PipeOptions.CurrentUserOnly);
            c.Connect(3000);
            var b = Encoding.UTF8.GetBytes(msg);
            c.Write(b, 0, b.Length);
        }
        catch (Exception) { }
    }

    public void Listen(Action<string> onMessage)
    {
        var t = new Thread(() =>
        {
            while (true)
            {
                try
                {
                    using var s = new NamedPipeServerStream(pipe, PipeDirection.In, 1, PipeTransmissionMode.Byte, PipeOptions.CurrentUserOnly);
                    s.WaitForConnection();
                    using var r = new StreamReader(s, Encoding.UTF8);
                    var msg = r.ReadToEnd();
                    if (msg.Length <= 4096) onMessage(msg);
                }
                catch (Exception) { Thread.Sleep(500); }
            }
        }) { IsBackground = true, Name = "single-instance" };
        t.Start();
    }

    public void Dispose()
    {
        if (IsFirst) { try { mutex.ReleaseMutex(); } catch (Exception) { } }
        mutex.Dispose();
    }
}

static class Native
{
    public const int ASFW_ANY = -1;
    [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int processId);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("shell32.dll")] public static extern int SHGetKnownFolderPath(ref Guid rfid, uint flags, IntPtr token, out IntPtr path);
}
