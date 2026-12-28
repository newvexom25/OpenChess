package com.openchess.app;

import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // before super: the bridge is built there, and it hands the launch intent to the plugins
        registerPlugin(SharedTextPlugin.class);
        super.onCreate(savedInstanceState);

        // Keep phones in portrait, but give tablets a proper landscape workspace.
        // smallestScreenWidthDp is stable across rotation, unlike screenWidthDp.
        int orientation = getResources().getConfiguration().smallestScreenWidthDp >= 600
                ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                : ActivityInfo.SCREEN_ORIENTATION_PORTRAIT;
        setRequestedOrientation(orientation);

        EdgeToEdge.enable(this);
    }
}
