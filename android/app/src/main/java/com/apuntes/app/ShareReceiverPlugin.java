package com.apuntes.app;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.webkit.MimeTypeMap;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "ShareReceiver")
public class ShareReceiverPlugin extends Plugin {

    private static final String EVENTO = "shareReceived";
    private static final String CARPETA_CACHE = "shared";
    private static final int MAX_IMAGENES = 20;
    private static final long MAX_BYTES_IMAGEN = 50L * 1024L * 1024L;
    private static final ExecutorService EJECUTOR = Executors.newSingleThreadExecutor();

    private static ShareReceiverPlugin instancia;
    private static JSObject pendiente;

    @Override
    public void load() {
        synchronized (ShareReceiverPlugin.class) {
            instancia = this;
            if (pendiente != null) {
                notifyListeners(EVENTO, pendiente, true);
                pendiente = null;
            }
        }
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (ShareReceiverPlugin.class) {
            if (instancia == this) {
                instancia = null;
            }
        }
        super.handleOnDestroy();
    }

    private static void entregar(JSObject datos) {
        synchronized (ShareReceiverPlugin.class) {
            if (instancia != null) {
                instancia.notifyListeners(EVENTO, datos, true);
            } else {
                pendiente = datos;
            }
        }
    }

    public static void procesarIntent(final Context contexto, final Intent intent) {
        if (intent == null) {
            return;
        }
        final String accion = intent.getAction();
        if (!Intent.ACTION_SEND.equals(accion) && !Intent.ACTION_SEND_MULTIPLE.equals(accion)) {
            return;
        }

        final CharSequence texto = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        final String asunto = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        final List<Uri> uris = new ArrayList<>();

        if (Intent.ACTION_SEND.equals(accion)) {
            Uri unica = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class);
            if (unica != null) {
                uris.add(unica);
            }
        } else {
            ArrayList<Uri> varias = IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri.class);
            if (varias != null) {
                uris.addAll(varias);
            }
        }
        intent.setAction(null);

        final Context aplicacion = contexto.getApplicationContext();
        EJECUTOR.execute(
            new Runnable() {
                @Override
                public void run() {
                    JSArray imagenes = new JSArray();
                    int copiadas = 0;
                    for (Uri uri : uris) {
                        if (copiadas >= MAX_IMAGENES) {
                            break;
                        }
                        String ruta = copiarImagen(aplicacion, uri);
                        if (ruta != null) {
                            imagenes.put(ruta);
                            copiadas += 1;
                        }
                    }

                    JSObject datos = new JSObject();
                    datos.put("text", texto != null ? texto.toString() : "");
                    datos.put("subject", asunto != null ? asunto : "");
                    datos.put("images", imagenes);

                    boolean hayTexto = texto != null && texto.toString().trim().length() > 0;
                    if (hayTexto || copiadas > 0) {
                        entregar(datos);
                    }
                }
            }
        );
    }

    private static String copiarImagen(Context contexto, Uri uri) {
        ContentResolver resolver = contexto.getContentResolver();
        String tipo = resolver.getType(uri);
        if (tipo == null || !tipo.startsWith("image/")) {
            return null;
        }

        String extension = MimeTypeMap.getSingleton().getExtensionFromMimeType(tipo);
        if (extension == null || extension.isEmpty()) {
            extension = "img";
        }

        File carpeta = new File(contexto.getCacheDir(), CARPETA_CACHE);
        if (!carpeta.exists() && !carpeta.mkdirs()) {
            return null;
        }
        File destino = new File(carpeta, UUID.randomUUID().toString() + "." + extension);

        try (InputStream entrada = resolver.openInputStream(uri); OutputStream salida = new FileOutputStream(destino)) {
            if (entrada == null) {
                return null;
            }
            byte[] buffer = new byte[16 * 1024];
            long total = 0;
            int leidos;
            while ((leidos = entrada.read(buffer)) != -1) {
                total += leidos;
                if (total > MAX_BYTES_IMAGEN) {
                    salida.close();
                    destino.delete();
                    return null;
                }
                salida.write(buffer, 0, leidos);
            }
            return Uri.fromFile(destino).toString();
        } catch (IOException | SecurityException error) {
            destino.delete();
            return null;
        }
    }
}
