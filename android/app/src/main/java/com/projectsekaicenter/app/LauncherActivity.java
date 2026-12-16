package com.projectsekaicenter.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.os.Build;
import android.os.Bundle;

import androidx.browser.trusted.TrustedWebActivityIntentBuilder;

import com.google.androidbrowserhelper.trusted.LauncherActivityMetadata;
import com.google.androidbrowserhelper.trusted.TwaLauncher;

/** 開 App → 用 Trusted Web Activity 全螢幕開網站（設定都在 AndroidManifest.xml 的 meta-data）。 */
public class LauncherActivity extends com.google.androidbrowserhelper.trusted.LauncherActivity {
    /**
     * 沒有 Chrome 時改開我們自己的 WebViewActivity（加強版：網頁全螢幕時藏導覽列、螢幕常亮、高更新率），
     * 其餘跟 androidbrowserhelper 的 WEBVIEW_FALLBACK_STRATEGY 一樣：同一組網址、顏色、信任網域。
     */
    private static final TwaLauncher.FallbackStrategy WEBVIEW_ACTIVITY_FALLBACK =
            (Context context, TrustedWebActivityIntentBuilder builder, String providerPackage, Runnable done) -> {
                Intent intent = com.google.androidbrowserhelper.trusted.WebViewFallbackActivity.createLaunchIntent(
                        context, builder.getUri(), LauncherActivityMetadata.parse(context));
                intent.setClass(context, WebViewActivity.class);
                context.startActivity(intent);
                if (done != null) done.run();
            };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Android 8.0 的透明 Activity 指定方向會閃退，所以只在其他版本設定；手機直橫都可以
        if (Build.VERSION.SDK_INT != Build.VERSION_CODES.O) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        }
    }

    @Override
    protected TwaLauncher.FallbackStrategy getFallbackStrategy() {
        TwaLauncher.FallbackStrategy s = super.getFallbackStrategy();
        // 只換掉「改用 WebView」這一種；其他（例如指定瀏覽器不在的提示）照原樣
        return s == TwaLauncher.WEBVIEW_FALLBACK_STRATEGY ? WEBVIEW_ACTIVITY_FALLBACK : s;
    }
}
