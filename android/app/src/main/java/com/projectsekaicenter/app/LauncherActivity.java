package com.projectsekaicenter.app;

import android.content.pm.ActivityInfo;
import android.os.Build;
import android.os.Bundle;

/** 開 App → 用 Trusted Web Activity 全螢幕開網站（設定都在 AndroidManifest.xml 的 meta-data）。 */
public class LauncherActivity extends com.google.androidbrowserhelper.trusted.LauncherActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Android 8.0 的透明 Activity 指定方向會閃退，所以只在其他版本設定；手機直橫都可以
        if (Build.VERSION.SDK_INT != Build.VERSION_CODES.O) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        }
    }
}
