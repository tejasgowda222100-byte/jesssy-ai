package com.ubintze.jessyai;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialException;

import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.ubintze.jessyai.BuildConfig;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final String SITE_URL = "https://jesssy-ai.onrender.com/?app=android";
    private static final String API_URL = "https://jesssy-ai.onrender.com";
    private static final int AUDIO_PERMISSION_REQUEST = 4101;
    private static final int FILE_PICKER_REQUEST = 4102;

    private CredentialManager credentialManager;
    private final Executor mainExecutor = command -> runOnUiThread(command);
    private final ExecutorService networkExecutor = Executors.newSingleThreadExecutor();
    private LinearLayout gate;
    private TextView status;
    private WebView webView;
    private JSONObject signedInProfile;
    private ValueCallback<Uri[]> pendingFileChooser;
    private PermissionRequest pendingAudioRequest;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.rgb(18, 14, 29));
        getWindow().setNavigationBarColor(Color.rgb(18, 14, 29));
        credentialManager = CredentialManager.create(this);
        showSignInGate();
    }

    private void showSignInGate() {
        if (webView != null) {
            webView.stopLoading();
            webView.destroy();
            webView = null;
        }
        gate = new LinearLayout(this);
        gate.setOrientation(LinearLayout.VERTICAL);
        gate.setGravity(Gravity.CENTER);
        gate.setPadding(dp(28), dp(32), dp(28), dp(32));
        gate.setBackgroundColor(Color.rgb(18, 14, 29));

        TextView orb = new TextView(this);
        orb.setText("✦");
        orb.setTextColor(Color.rgb(255, 247, 251));
        orb.setTextSize(38);
        orb.setGravity(Gravity.CENTER);
        GradientDrawable orbBackground = new GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                new int[]{Color.rgb(255, 115, 153), Color.rgb(167, 139, 250), Color.rgb(255, 189, 112)});
        orbBackground.setShape(GradientDrawable.OVAL);
        orb.setBackground(orbBackground);
        gate.addView(orb, new LinearLayout.LayoutParams(dp(88), dp(88)));

        TextView title = new TextView(this);
        title.setText("JESSY AI");
        title.setTextColor(Color.WHITE);
        title.setTextSize(29);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, dp(18), 0, dp(4));
        gate.addView(title, new LinearLayout.LayoutParams(-1, -2));

        TextView tagline = new TextView(this);
        tagline.setText("UBINTZE TECHNOLOGY · Founder: TEJAS GOWDA C");
        tagline.setTextColor(Color.rgb(194, 180, 197));
        tagline.setTextSize(13);
        tagline.setGravity(Gravity.CENTER);
        tagline.setPadding(0, dp(4), 0, dp(22));
        gate.addView(tagline, new LinearLayout.LayoutParams(-1, -2));

        Button google = new Button(this);
        google.setText("Continue with Google");
        google.setOnClickListener(view -> signInWithGoogle());
        gate.addView(google, new LinearLayout.LayoutParams(-1, dp(52)));

        Button guest = new Button(this);
        guest.setText("Continue as guest");
        guest.setOnClickListener(view -> {
            signedInProfile = null;
            openChat();
        });
        LinearLayout.LayoutParams guestParams = new LinearLayout.LayoutParams(-1, dp(52));
        guestParams.topMargin = dp(10);
        gate.addView(guest, guestParams);

        status = new TextView(this);
        status.setText("Your Google password stays with Google. Guest chats stay on this device.");
        status.setTextColor(Color.rgb(194, 180, 197));
        status.setTextSize(12);
        status.setGravity(Gravity.CENTER);
        status.setPadding(0, dp(18), 0, 0);
        gate.addView(status, new LinearLayout.LayoutParams(-1, -2));

        setContentView(gate);
    }

    private void signInWithGoogle() {
        status.setText("Choose a Google account…");
        GetSignInWithGoogleOption googleOption =
                new GetSignInWithGoogleOption.Builder(BuildConfig.GOOGLE_WEB_CLIENT_ID).build();
        GetCredentialRequest request = new GetCredentialRequest.Builder()
                .addCredentialOption(googleOption)
                .build();

        credentialManager.getCredentialAsync(
                this,
                request,
                null,
                mainExecutor,
                new androidx.credentials.CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                    @Override
                    public void onResult(GetCredentialResponse response) {
                        Credential credential = response.getCredential();
                        if (!(credential instanceof CustomCredential)
                                || !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                            status.setText("Google did not return a sign-in token. Try again or continue as a guest.");
                            return;
                        }
                        try {
                            GoogleIdTokenCredential googleCredential =
                                    GoogleIdTokenCredential.createFrom(((CustomCredential) credential).getData());
                            verifyTokenOnServer(googleCredential.getIdToken());
                        } catch (Exception error) {
                            status.setText("Google sign-in could not be read. Try again or continue as a guest.");
                        }
                    }

                    @Override
                    public void onError(GetCredentialException error) {
                        status.setText("Google sign-in was cancelled or unavailable. Guest mode is still ready.");
                    }
                });
    }

    private void verifyTokenOnServer(String idToken) {
        status.setText("Verifying your Google account securely…");
        networkExecutor.execute(() -> {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(API_URL + "/auth/google").openConnection();
                connection.setRequestMethod("POST");
                connection.setConnectTimeout(12000);
                connection.setReadTimeout(12000);
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                byte[] body = new JSONObject().put("credential", idToken).toString()
                        .getBytes(StandardCharsets.UTF_8);
                try (OutputStream output = connection.getOutputStream()) {
                    output.write(body);
                }
                int code = connection.getResponseCode();
                InputStream input = code >= 200 && code < 300
                        ? connection.getInputStream() : connection.getErrorStream();
                StringBuilder text = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(input, StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) text.append(line);
                }
                if (code < 200 || code >= 300) {
                    throw new IllegalStateException("Account could not be verified by JESSY.");
                }
                JSONObject profile = new JSONObject(text.toString());
                runOnUiThread(() -> {
                    signedInProfile = profile;
                    openChat();
                });
            } catch (Exception error) {
                runOnUiThread(() -> status.setText("Account verification failed. Guest mode remains available."));
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
    }

    private void openChat() {
        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(18, 14, 29));
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setAllowFileAccess(false);
        webView.getSettings().setAllowContentAccess(true);
        webView.getSettings().setMediaPlaybackRequiresUserGesture(false);
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("jessyapp".equalsIgnoreCase(uri.getScheme())) {
                    String action = uri.getHost();
                    if ("sign-out".equals(action) || "switch-account".equals(action)) {
                        signedInProfile = null;
                        showSignInGate();
                        return true;
                    }
                    return true;
                }
                if (!"jesssy-ai.onrender.com".equalsIgnoreCase(uri.getHost())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception error) {
                        Toast.makeText(MainActivity.this, "Could not open that link.", Toast.LENGTH_SHORT).show();
                    }
                    return true;
                }
                return false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                String profileArg = "null";
                if (signedInProfile != null) {
                    profileArg = "JSON.parse(" + JSONObject.quote(signedInProfile.toString()) + ")";
                }
                view.evaluateJavascript(
                        "if(window.enterJessyFromNative){window.enterJessyFromNative(" + profileArg + ");}",
                        null
                );
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    boolean asksForAudio = false;
                    for (String resource : request.getResources()) {
                        if (RESOURCE_AUDIO_CAPTURE.equals(resource)) asksForAudio = true;
                    }
                    if (!asksForAudio) {
                        request.deny();
                        return;
                    }
                    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(new String[]{RESOURCE_AUDIO_CAPTURE});
                    } else {
                        pendingAudioRequest = request;
                        requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, AUDIO_PERMISSION_REQUEST);
                    }
                });
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pendingFileChooser != null) pendingFileChooser.onReceiveValue(null);
                pendingFileChooser = callback;
                Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                picker.addCategory(Intent.CATEGORY_OPENABLE);
                picker.setType("*/*");
                picker.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"text/plain", "text/markdown", "text/csv", "application/json", "application/pdf", "image/*"});
                try {
                    startActivityForResult(picker, FILE_PICKER_REQUEST);
                    return true;
                } catch (Exception error) {
                    pendingFileChooser = null;
                    callback.onReceiveValue(null);
                    Toast.makeText(MainActivity.this, "File picker is unavailable.", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }
        });
        setContentView(webView);
        webView.loadUrl(SITE_URL);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == AUDIO_PERMISSION_REQUEST && pendingAudioRequest != null) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                pendingAudioRequest.grant(new String[]{WebChromeClient.RESOURCE_AUDIO_CAPTURE});
            } else {
                pendingAudioRequest.deny();
            }
            pendingAudioRequest = null;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != FILE_PICKER_REQUEST || pendingFileChooser == null) return;
        Uri[] results = null;
        if (resultCode == Activity.RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                int count = data.getClipData().getItemCount();
                results = new Uri[count];
                for (int i = 0; i < count; i++) results[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) {
                results = new Uri[]{data.getData()};
            }
        }
        pendingFileChooser.onReceiveValue(results);
        pendingFileChooser = null;
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else if (webView != null) {
            webView.loadUrl(SITE_URL);
        } else {
            super.onBackPressed();
        }
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        networkExecutor.shutdownNow();
        super.onDestroy();
    }
}
