import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const cfg = JSON.parse(readFileSync(path.join(root, 'capacitor.config.json'), 'utf8'));
const pkg = cfg.appId;
const androidDir = path.join(root, 'android');
if (!existsSync(androidDir)) { console.log('[patch] no android/ folder, run: npx cap add android'); process.exit(0); }

// --- 1. Manifest: landscape + large heap (avoid duplicate attributes)
const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
let xml = readFileSync(manifestPath, 'utf8');
if (!xml.includes('android:screenOrientation')) {
  xml = xml.replace(
    /(<activity[^>]*android:name="\.?MainActivity")/,
    '$1\n            android:screenOrientation="sensorLandscape"'
  );
}
if (!xml.includes('android:configChanges')) {
  xml = xml.replace(
    /(<activity[^>]*android:name="\.?MainActivity")/,
    '$1\n            android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode"'
  );
}
if (!xml.includes('android:largeHeap')) {
  xml = xml.replace(/(<application\b)/, '$1\n        android:largeHeap="true"');
}
if (!xml.includes('android:hardwareAccelerated')) {
  xml = xml.replace(/(<application\b)/, '$1\n        android:hardwareAccelerated="true"');
}
writeFileSync(manifestPath, xml);
console.log('[patch] AndroidManifest.xml updated');

// --- 2. MainActivity: immersive sticky fullscreen + keep screen on
const javaDir = path.join(androidDir, 'app', 'src', 'main', 'java', ...pkg.split('.'));
mkdirSync(javaDir, { recursive: true });
writeFileSync(path.join(javaDir, 'MainActivity.java'), `package ${pkg};

import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemUi();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    private void hideSystemUi() {
        View decor = getWindow().getDecorView();
        decor.setSystemUiVisibility(
              View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }
}
`);
console.log('[patch] MainActivity.java written');

// --- 3. Gradle memory
const gp = path.join(androidDir, 'gradle.properties');
let props = existsSync(gp) ? readFileSync(gp, 'utf8') : '';
if (!props.includes('-Xmx')) props += '\norg.gradle.jvmargs=-Xmx3072m -XX:MaxMetaspaceSize=1024m\n';
writeFileSync(gp, props);
console.log('[patch] gradle.properties updated');
