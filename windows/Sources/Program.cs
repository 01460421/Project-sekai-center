// SEKAI 中心 Windows App：WinForms 視窗＋WebView2（Edge 同一套引擎），打開就是 https://project-sekai-center.com/ 。
// App 本身沒有網站內容，網站更新時不用重新發版。Windows 專屬的部分見 MainForm.cs 開頭與 windows/README.md。
//
// 這個檔只做啟動：
//   - 只開一個：已經開著時，第二次打開（或點 sekaicenter:// 連結）把網址交給開著的那個，自己結束。
//   - --smoke-out=<檔案>：CI 的冒煙測試用，WebView2 開好、第一頁載完後把結果寫進那個檔（見 .github/workflows/win-build.yml）。
namespace SekaiCenter;

static class Program
{
    [STAThread]
    static int Main(string[] args)
    {
        string? smokeOut = null;
        string? target = null;
        foreach (var a in args)
        {
            if (a.StartsWith("--smoke-out=", StringComparison.Ordinal)) smokeOut = a["--smoke-out=".Length..];
            else if (!a.StartsWith("--", StringComparison.Ordinal)) target ??= Links.FromArg(a);
        }

        using var single = new SingleInstance("SEKAICenter-single");
        if (!single.IsFirst && smokeOut == null)
        {
            Native.AllowSetForegroundWindow(Native.ASFW_ANY);   // 讓開著的那個可以跳到最前面
            single.Send(target ?? "");
            return 0;
        }

        ApplicationConfiguration.Initialize();
        var form = new MainForm(target, smokeOut);
        single.Listen(msg =>
        {
            try { form.BeginInvoke(() => form.OpenFromOutside(msg)); } catch (InvalidOperationException) { }
        });
        Application.Run(form);
        return 0;
    }
}
