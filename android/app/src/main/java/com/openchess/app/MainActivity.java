package com.openchess.app;

import android.content.pm.ActivityInfo;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Register before super: Capacitor constructs the bridge and discovers these plugins there.
        registerPlugin(SharedTextPlugin.class);
        registerPlugin(UpdateManagerPlugin.class);
        super.onCreate(savedInstanceState);

        // Tablets follow the physical device orientation in both portrait and landscape.
        // Phones remain portrait. smallestScreenWidthDp is stable across rotation.
        int orientation = getResources().getConfiguration().smallestScreenWidthDp >= 600
                ? ActivityInfo.SCREEN_ORIENTATION_SENSOR
                : ActivityInfo.SCREEN_ORIENTATION_PORTRAIT;
        setRequestedOrientation(orientation);

        EdgeToEdge.enable(this);
    }
}
