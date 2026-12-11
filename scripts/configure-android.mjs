import { existsSync, readFileSync, writeFileSync } from 'node:fs';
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

  if (!texto.includes('android:usesCleartextTraffic')) {
    texto = texto.replace('<application', '<application\n        android:usesCleartextTraffic="false"');
  }

  escribir(ruta, texto);
}

configurarVariables();
configurarGradleRaiz();
configurarWrapper();
configurarGradleProperties();
configurarManifest();

console.log('Android configurado: minSdk 24, compileSdk 35, targetSdk 35, permisos e intents de compartir.');
