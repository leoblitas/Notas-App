import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const android = join(raiz, 'android');

if (!existsSync(android)) {
  console.error('No existe la carpeta android/. Ejecuta primero: npx cap add android');
  process.exit(1);
}

function leer(ruta) {
  return readFileSync(ruta, 'utf8');
}

function escribir(ruta, contenido) {
  writeFileSync(ruta, contenido, 'utf8');
}

function configurarVariables() {
  const ruta = join(android, 'variables.gradle');
  let texto = leer(ruta);
  texto = texto.replace(/minSdkVersion\s*=\s*\d+/, 'minSdkVersion = 24');
  texto = texto.replace(/compileSdkVersion\s*=\s*\d+/, 'compileSdkVersion = 35');
  texto = texto.replace(/targetSdkVersion\s*=\s*\d+/, 'targetSdkVersion = 35');
  escribir(ruta, texto);
}

function configurarGradleRaiz() {
  const ruta = join(android, 'build.gradle');
  let texto = leer(ruta);
  texto = texto.replace(
    /classpath 'com\.android\.tools\.build:gradle:[^']+'/,
    "classpath 'com.android.tools.build:gradle:8.7.2'",
  );
  escribir(ruta, texto);
}

function configurarWrapper() {
  const ruta = join(android, 'gradle', 'wrapper', 'gradle-wrapper.properties');
  let texto = leer(ruta);
  texto = texto.replace(
    /distributionUrl=.*/,
    'distributionUrl=https\\://services.gradle.org/distributions/gradle-8.9-all.zip',
  );
  escribir(ruta, texto);
}

function configurarGradleProperties() {
  const ruta = join(android, 'gradle.properties');
  let texto = leer(ruta);
  texto = texto.replace(/org\.gradle\.jvmargs=.*/, 'org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8');
  if (!/android\.suppressUnsupportedCompileSdk/.test(texto)) {
    texto = texto.replace(/\s*$/, '\n') + 'android.suppressUnsupportedCompileSdk=35\n';
  }
  escribir(ruta, texto);
}

const PERMISOS = [
  '<uses-permission android:name="android.permission.INTERNET" />',
  '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
  '<uses-permission android:name="android.permission.CAMERA" />',
  '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
  '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
  '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />',
  '<uses-feature android:name="android.hardware.camera" android:required="false" />',
  '<uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />',
];

const INTENT_COMPARTIR = `
            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="text/plain" />
            </intent-filter>

            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="image/*" />
            </intent-filter>

            <intent-filter>
                <action android:name="android.intent.action.SEND_MULTIPLE" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="image/*" />
            </intent-filter>
`;

const INTENT_MULTIPLE_TEXTO = `
            <intent-filter>
                <action android:name="android.intent.action.SEND_MULTIPLE" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="text/plain" />
            </intent-filter>
`;

const BLOQUE_FIRMA = `    signingConfigs {
        release {
            if (tieneFirmaRelease) {
                storeFile file(keystoreFile)
                storePassword System.getenv("KEYSTORE_PASSWORD")
                keyAlias System.getenv("KEY_ALIAS")
                keyPassword System.getenv("KEY_PASSWORD")
            }
        }
    }
`;

const RUTAS_FILE_PROVIDER = `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <external-path name="my_images" path="." />
    <external-files-path name="my_files" path="." />
    <cache-path name="my_cache_images" path="." />
    <files-path name="my_internal_files" path="." />
</paths>
`;

const CONSULTA_CAMARA = `    <queries>
        <intent>
            <action android:name="android.media.action.IMAGE_CAPTURE" />
        </intent>
    </queries>
`;

const PROVEEDOR_ARCHIVOS = `
        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="\${applicationId}.fileprovider"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/file_paths"></meta-data>
        </provider>
`;

function configurarFileProvider() {
  const carpeta = join(android, 'app', 'src', 'main', 'res', 'xml');
  mkdirSync(carpeta, { recursive: true });
  escribir(join(carpeta, 'file_paths.xml'), RUTAS_FILE_PROVIDER);
}

function configurarFirma() {
  const ruta = join(android, 'app', 'build.gradle');
  let texto = leer(ruta);

  if (!texto.includes('def tieneFirmaRelease')) {
    texto = texto.replace(
      "apply plugin: 'com.android.application'\n",
      `apply plugin: 'com.android.application'

def keystoreFile = System.getenv("KEYSTORE_FILE")
def tieneFirmaRelease = keystoreFile != null && !keystoreFile.isEmpty() && file(keystoreFile).exists()
if (!tieneFirmaRelease) {
    logger.warn("KEYSTORE_FILE no está definido o no existe: el APK release se firmará con la clave de depuración.")
}
`,
    );
  }

  if (!texto.includes('signingConfigs {')) {
    texto = texto.replace(/(\n\s*defaultConfig \{)/, `\n${BLOQUE_FIRMA}$1`);
  }

  if (!texto.includes('signingConfig tieneFirmaRelease')) {
    texto = texto.replace(
      /(buildTypes \{\s*release \{)/,
      '$1\n            signingConfig tieneFirmaRelease ? signingConfigs.release : signingConfigs.debug',
    );
  }

  escribir(ruta, texto);
}

function configurarManifest() {
  const ruta = join(android, 'app', 'src', 'main', 'AndroidManifest.xml');
  let texto = leer(ruta);

  const faltantes = PERMISOS.filter((linea) => {
    const nombre = linea.match(/android:name="([^"]+)"/)[1];
    return !texto.includes(`android:name="${nombre}"`);
  });

  if (faltantes.length > 0) {
    const bloque = faltantes.map((linea) => `    ${linea}`).join('\n');
    texto = texto.replace('</manifest>', `${bloque}\n</manifest>`);
  }

  if (!texto.includes('android.intent.action.SEND"')) {
    texto = texto.replace(/(\s*)<\/activity>/, `\n${INTENT_COMPARTIR}$1</activity>`);
  }

  if (!/SEND_MULTIPLE[\s\S]*?text\/plain/.test(texto)) {
    texto = texto.replace(/(\s*)<\/activity>/, `\n${INTENT_MULTIPLE_TEXTO}$1</activity>`);
  }

  if (!texto.includes('android.media.action.IMAGE_CAPTURE')) {
    texto = texto.replace('<application', `${CONSULTA_CAMARA}\n    <application`);
  }

  if (!texto.includes('androidx.core.content.FileProvider')) {
    texto = texto.replace('</application>', `${PROVEEDOR_ARCHIVOS}    </application>`);
  }

  if (!texto.includes('android:usesCleartextTraffic')) {
    texto = texto.replace('<application', '<application\n        android:usesCleartextTraffic="false"');
  }

  escribir(ruta, texto);
}

configurarVariables();
configurarGradleRaiz();
configurarWrapper();
configurarGradleProperties();
configurarFileProvider();
configurarFirma();
configurarManifest();

console.log(
  'Android configurado: minSdk 24, compileSdk 35, targetSdk 35, permisos, cámara, FileProvider e intents de compartir y firma release.',
);
