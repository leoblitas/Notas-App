import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { actualizarAjustes, useAjustes } from '../hooks/useSettings';
import { useSyncDrive } from '../hooks/useSyncDrive';
import {
  COLORES_ACENTO,
  INTERLINEADO_MAX,
  INTERLINEADO_MIN,
  INTERLINEADO_PASO,
  OPCIONES_FUENTE,
  OPCIONES_TEMA,
  TAMANO_MAX,
  TAMANO_MIN,
  MODELO_GEMINI_POR_DEFECTO,
  guardarGeminiApiKey,
  guardarGeminiModelo,
  guardarGoogleClientId,
  leerGeminiApiKey,
  leerGeminiModelo,
  leerGoogleClientId,
} from '../lib/settings';
import {
  conectarGoogle,
  desconectarGoogle,
  reiniciarClienteGoogle,
  sincronizarAhora,
} from '../services/driveSyncService';

interface SettingsScreenProps {
  onClose: () => void;
}

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="border-b border-borde px-4 py-5">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-suave">{titulo}</h2>
      {children}
    </section>
  );
}

export default function SettingsScreen({ onClose }: SettingsScreenProps) {
  const ajustes = useAjustes();
  const [clave, setClave] = useState('');
  const [claveGuardada, setClaveGuardada] = useState(false);
  const [claveVisible, setClaveVisible] = useState(false);
  const [mensajeClave, setMensajeClave] = useState<string | null>(null);
  const sync = useSyncDrive();
  const [clientId, setClientId] = useState('');
  const [mensajeClientId, setMensajeClientId] = useState<string | null>(null);
  const [modelo, setModelo] = useState(MODELO_GEMINI_POR_DEFECTO);
  const [mensajeModelo, setMensajeModelo] = useState<string | null>(null);

  useEffect(() => {
    let cancelado = false;
    void leerGeminiApiKey().then((valor) => {
      if (!cancelado) {
        setClave(valor);
        setClaveGuardada(valor !== '');
      }
    });
    void leerGoogleClientId().then((valor) => {
      if (!cancelado) {
        setClientId(valor);
      }
    });
    void leerGeminiModelo().then((valor) => {
      if (!cancelado) {
        setModelo(valor);
      }
    });
    return () => {
      cancelado = true;
    };
  }, []);

  async function guardarClientId(): Promise<void> {
    try {
      await guardarGoogleClientId(clientId);
      reiniciarClienteGoogle();
      setClientId(clientId.trim());
      setMensajeClientId(
        clientId.trim() === '' ? 'Client ID eliminado.' : 'Client ID guardado en este dispositivo.',
      );
    } catch (error) {
      console.error('No se pudo guardar el Client ID', error);
      setMensajeClientId('No se pudo guardar el Client ID. Inténtalo de nuevo.');
    }
  }

  function textoUltimaSincronizacion(): string {
    if (sync.ultimaSincronizacion === null) {
      return 'Todavía no se ha sincronizado.';
    }
    const fecha = new Intl.DateTimeFormat('es', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(sync.ultimaSincronizacion));
    return `Última sincronización: ${fecha}.`;
  }

  async function guardarModelo(restablecer: boolean): Promise<void> {
    try {
      const nuevo = restablecer ? MODELO_GEMINI_POR_DEFECTO : modelo.trim().replace(/^models\//, '');
      await guardarGeminiModelo(nuevo);
      const vigente = await leerGeminiModelo();
      setModelo(vigente);
      setMensajeModelo(`Modelo en uso: ${vigente}.`);
    } catch (error) {
      console.error('No se pudo guardar el modelo', error);
      setMensajeModelo('No se pudo guardar el modelo. Inténtalo de nuevo.');
    }
  }

  async function guardarClave(): Promise<void> {
    try {
      await guardarGeminiApiKey(clave);
      const limpia = clave.trim();
      setClave(limpia);
      setClaveGuardada(limpia !== '');
      setMensajeClave(
        limpia === '' ? 'No hay clave guardada.' : 'Clave guardada en este dispositivo.',
      );
    } catch (error) {
      console.error('No se pudo guardar la API Key', error);
      setMensajeClave('No se pudo guardar la clave. Inténtalo de nuevo.');
    }
  }

  async function borrarClave(): Promise<void> {
    try {
      await guardarGeminiApiKey('');
      setClave('');
      setClaveGuardada(false);
      setMensajeClave('Clave eliminada de este dispositivo.');
    } catch (error) {
      console.error('No se pudo borrar la API Key', error);
      setMensajeClave('No se pudo eliminar la clave. Inténtalo de nuevo.');
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-fondo text-texto">
      <header className="flex shrink-0 items-center gap-2 border-b border-borde px-2 pb-2 pt-[max(env(safe-area-inset-top),0.5rem)]">
        <button
          type="button"
          aria-label="Volver a la lista"
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-full text-xl"
        >
          ←
        </button>
        <h1 className="text-xl font-semibold">Ajustes</h1>
      </header>

      <main className="flex-1 overflow-y-auto pb-[max(env(safe-area-inset-bottom),1rem)]">
        <Seccion titulo="Tema">
          <div role="radiogroup" aria-label="Tema de la aplicación" className="flex flex-col gap-2">
            {OPCIONES_TEMA.map((opcion) => {
              const elegido = ajustes.tema === opcion.valor;
              return (
                <button
                  key={opcion.valor}
                  type="button"
                  role="radio"
                  aria-checked={elegido}
                  onClick={() => actualizarAjustes({ tema: opcion.valor })}
                  className={`flex items-center justify-between rounded-lg border-2 px-3 py-3 text-left ${
                    elegido ? 'border-acento' : 'border-borde'
                  } bg-superficie`}
                >
                  <span>
                    <span className="block text-texto">{opcion.nombre}</span>
                    <span className="block text-xs text-suave">{opcion.detalle}</span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={`h-5 w-5 rounded-full border-2 ${
                      elegido ? 'border-acento bg-acento' : 'border-borde'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </Seccion>

        <Seccion titulo="Color de acento">
          <div role="radiogroup" aria-label="Color de acento" className="flex flex-wrap gap-3">
            {COLORES_ACENTO.map((opcion) => {
              const elegido = ajustes.acento === opcion.valor;
              return (
                <button
                  key={opcion.valor}
                  type="button"
                  role="radio"
                  aria-checked={elegido}
                  aria-label={opcion.nombre}
                  onClick={() => actualizarAjustes({ acento: opcion.valor })}
                  className={`flex h-10 w-10 items-center justify-center rounded-full border-2 text-white ${
                    elegido ? 'border-texto' : 'border-borde'
                  }`}
                  style={{ backgroundColor: opcion.valor }}
                >
                  {elegido ? '✓' : ''}
                </button>
              );
            })}
          </div>
        </Seccion>

        <Seccion titulo="Tipografía">
          <div role="radiogroup" aria-label="Familia tipográfica" className="flex gap-2">
            {OPCIONES_FUENTE.map((opcion) => {
              const elegida = ajustes.familia === opcion.valor;
              return (
                <button
                  key={opcion.valor}
                  type="button"
                  role="radio"
                  aria-checked={elegida}
                  onClick={() => actualizarAjustes({ familia: opcion.valor })}
                  className={`flex-1 rounded-lg border-2 bg-superficie px-2 py-3 text-sm text-texto ${
                    elegida ? 'border-acento' : 'border-borde'
                  }`}
                  style={{ fontFamily: opcion.css }}
                >
                  {opcion.nombre}
                </button>
              );
            })}
          </div>

          <label className="mt-5 block text-sm text-texto">
            <span className="flex items-center justify-between">
              <span>Tamaño base</span>
              <span className="text-suave">{ajustes.tamano} px</span>
            </span>
            <input
              type="range"
              min={TAMANO_MIN}
              max={TAMANO_MAX}
              step={1}
              value={ajustes.tamano}
              onChange={(evento) => actualizarAjustes({ tamano: Number(evento.target.value) })}
              className="mt-2 w-full"
            />
          </label>

          <label className="mt-5 block text-sm text-texto">
            <span className="flex items-center justify-between">
              <span>Interlineado</span>
              <span className="text-suave">{ajustes.interlineado.toFixed(1)}</span>
            </span>
            <input
              type="range"
              min={INTERLINEADO_MIN}
              max={INTERLINEADO_MAX}
              step={INTERLINEADO_PASO}
              value={ajustes.interlineado}
              onChange={(evento) =>
                actualizarAjustes({
                  interlineado: Math.round(Number(evento.target.value) * 10) / 10,
                })
              }
              className="mt-2 w-full"
            />
          </label>

          <p className="mt-5 rounded-lg bg-superficie p-3 text-texto">
            Así se verá el texto de tus apuntes. Ajusta la familia, el tamaño y el interlineado
            hasta que la lectura sea cómoda.
          </p>
        </Seccion>

        <Seccion titulo="Inteligencia artificial (Gemini)">
          <label className="block text-sm text-texto">
            API Key de Gemini
            <div className="mt-2 flex gap-2">
              <input
                type={claveVisible ? 'text' : 'password'}
                value={clave}
                onChange={(evento) => {
                  setClave(evento.target.value);
                  setMensajeClave(null);
                }}
                placeholder="Pega aquí tu clave"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="done"
                className="min-w-0 flex-1 rounded-lg border border-borde bg-superficie px-3 py-2 text-texto outline-none placeholder:text-suave"
              />
              <button
                type="button"
                onClick={() => setClaveVisible((visible) => !visible)}
                className="rounded-lg border border-borde px-3 text-sm text-texto"
              >
                {claveVisible ? 'Ocultar' : 'Mostrar'}
              </button>
            </div>
          </label>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => {
                void guardarClave();
              }}
              className="rounded-full bg-acento px-4 py-2 text-sm text-white"
            >
              Guardar clave
            </button>
            {claveGuardada && (
              <button
                type="button"
                onClick={() => {
                  void borrarClave();
                }}
                className="rounded-full border border-borde px-4 py-2 text-sm text-texto"
              >
                Eliminar
              </button>
            )}
          </div>
          {mensajeClave !== null && (
            <p role="status" className="mt-2 text-sm text-suave">
              {mensajeClave}
            </p>
          )}
          <label className="mt-5 block text-sm text-texto">
            Modelo de Gemini
            <input
              type="text"
              value={modelo}
              onChange={(evento) => {
                setModelo(evento.target.value);
                setMensajeModelo(null);
              }}
              placeholder={MODELO_GEMINI_POR_DEFECTO}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="done"
              className="mt-2 w-full rounded-lg border border-borde bg-superficie px-3 py-2 text-texto outline-none placeholder:text-suave"
            />
          </label>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => {
                void guardarModelo(false);
              }}
              className="rounded-full bg-acento px-4 py-2 text-sm text-white"
            >
              Guardar modelo
            </button>
            <button
              type="button"
              onClick={() => {
                void guardarModelo(true);
              }}
              className="rounded-full border border-borde px-4 py-2 text-sm text-texto"
            >
              Restablecer
            </button>
          </div>
          {mensajeModelo !== null && (
            <p role="status" className="mt-2 text-sm text-suave">
              {mensajeModelo}
            </p>
          )}
          <p className="mt-3 text-xs text-suave">
            La clave se guarda solo en las preferencias locales de este dispositivo y se usa
            únicamente para llamar a Gemini directamente desde la aplicación.
          </p>
        </Seccion>

        <Seccion titulo="Copia de seguridad en Google Drive">
          <label className="block text-sm text-texto">
            Google Web Client ID
            <input
              type="text"
              value={clientId}
              onChange={(evento) => {
                setClientId(evento.target.value);
                setMensajeClientId(null);
              }}
              placeholder="123456-abc.apps.googleusercontent.com"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="done"
              className="mt-2 w-full rounded-lg border border-borde bg-superficie px-3 py-2 text-texto outline-none placeholder:text-suave"
            />
          </label>
          <button
            type="button"
            onClick={() => {
              void guardarClientId();
            }}
            className="mt-3 rounded-full bg-acento px-4 py-2 text-sm text-white"
          >
            Guardar Client ID
          </button>
          {mensajeClientId !== null && (
            <p role="status" className="mt-2 text-sm text-suave">
              {mensajeClientId}
            </p>
          )}

          <div className="mt-5 rounded-lg border border-borde bg-superficie p-3 text-sm text-texto">
            <p>
              {sync.conectado
                ? `Cuenta conectada${sync.email !== '' ? `: ${sync.email}` : '.'}`
                : 'No hay ninguna cuenta de Google conectada.'}
            </p>
            <p className="mt-1 text-suave">{textoUltimaSincronizacion()}</p>
            {sync.sincronizando && (
              <p role="status" className="mt-1 text-suave">
                {sync.progreso !== '' ? sync.progreso : 'Sincronizando…'}
              </p>
            )}
            {sync.ultimoError !== null && (
              <p role="alert" className="mt-1 text-texto">
                Error: {sync.ultimoError}
              </p>
            )}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {sync.conectado ? (
              <>
                <button
                  type="button"
                  disabled={sync.sincronizando}
                  onClick={() => {
                    void sincronizarAhora('manual');
                  }}
                  className="rounded-full bg-acento px-4 py-2 text-sm text-white disabled:opacity-50"
                >
                  Sincronizar ahora
                </button>
                <button
                  type="button"
                  disabled={sync.sincronizando}
                  onClick={() => {
                    void desconectarGoogle();
                  }}
                  className="rounded-full border border-borde px-4 py-2 text-sm text-texto disabled:opacity-50"
                >
                  Desconectar cuenta
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={sync.sincronizando}
                onClick={() => {
                  void conectarGoogle();
                }}
                className="rounded-full bg-acento px-4 py-2 text-sm text-white disabled:opacity-50"
              >
                Conectar cuenta de Google
              </button>
            )}
          </div>

          <p className="mt-3 text-xs text-suave">
            Las notas y las imágenes se respaldan en la carpeta ApuntesApp_Backup de tu Drive. La app
            solo ve los archivos que ella misma crea (permiso drive.file). Se sincroniza al abrir la
            app y al recuperar la conexión; si una nota se editó en dos lugares, prevalece la edición
            más reciente. Para obtener el Client ID crea en Google Cloud un cliente OAuth «Aplicación
            web» y otro «Android» con el paquete com.apuntes.app y la huella SHA-1 de tu keystore.
          </p>
        </Seccion>
      </main>
    </div>
  );
}
