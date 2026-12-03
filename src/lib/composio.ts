import { randomUUID } from "crypto";
import { leerConfig } from "@/lib/config";

/**
 * Instagram vía Composio: cuentas conectadas, herramientas y ejecución.
 * Solo el servidor habla con Composio; la llave nunca sale de aquí.
 *
 * Las acciones que publican o escriben a otras personas no se ejecutan cuando
 * el agente las pide: quedan pendientes hasta que alguien pulsa "Confirmar" en
 * el chat (ver `/api/composio/confirmar`).
 */

const BASE = "https://backend.composio.dev/api/v3";
const USUARIO = "intrebu"; // user_id de Composio con el que se conectan las cuentas de la oficina

/** Publican, responden o escriben a terceros: siempre con confirmación humana. */
export const REQUIEREN_CONFIRMACION = new Set([
  "INSTAGRAM_CREATE_POST",
  "INSTAGRAM_REPLY_TO_COMMENT",
  "INSTAGRAM_SEND_TEXT_MESSAGE",
  "INSTAGRAM_SEND_IMAGE",
]);

const MAX_RESULTADO = 15_000;

export class ComposioError extends Error {}

function llave(): string {
  const k = leerConfig().composioKey;
  if (!k) throw new ComposioError("Falta la llave de Composio en ⚙ Ajustes.");
  return k;
}

async function api<T>(ruta: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${BASE}${ruta}`, {
    ...init,
    headers: { "x-api-key": llave(), "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  const texto = await r.text();
  if (!r.ok) throw new ComposioError(`Composio respondió ${r.status}: ${texto.slice(0, 300)}`);
  return (texto ? JSON.parse(texto) : {}) as T;
}

// ── Cuentas ────────────────────────────────────────────────────────────────

export interface CuentaInstagram {
  id: string; // connected_account_id (ca_…)
  estado: string;
  userId: string;
}

export async function cuentasInstagram(): Promise<CuentaInstagram[]> {
  const j = await api<{ items?: { id: string; status: string; user_id?: string; toolkit?: { slug?: string } }[] }>(
    "/connected_accounts?limit=100",
  );
  return (j.items ?? [])
    .filter((a) => a.toolkit?.slug === "instagram" && a.status === "ACTIVE")
    .map((a) => ({ id: a.id, estado: a.status, userId: a.user_id ?? USUARIO }));
}

/** Intentos de conexión que nunca terminaron (el login se abrió y se cerró sin completar). */
export async function limpiarIntentosInstagram(): Promise<number> {
  const j = await api<{ items?: { id: string; status: string; toolkit?: { slug?: string } }[] }>("/connected_accounts?limit=100");
  const viejos = (j.items ?? []).filter((a) => a.toolkit?.slug === "instagram" && a.status !== "ACTIVE");
  for (const a of viejos) await quitarCuenta(a.id).catch(() => {});
  return viejos.length;
}

export async function quitarCuenta(id: string): Promise<void> {
  if (!/^ca_[A-Za-z0-9_-]+$/.test(id)) throw new ComposioError("Cuenta no válida.");
  await api(`/connected_accounts/${id}`, { method: "DELETE" });
}

export interface PerfilInstagram {
  cuenta: string;
  usuario?: string;
  nombre?: string;
  seguidores?: number;
  foto?: string;
  error?: string;
}

/** Usuario, nombre y seguidores de una cuenta conectada (para mostrarla en Ajustes). */
export async function perfilInstagram(cuenta: string): Promise<PerfilInstagram> {
  try {
    const d = JSON.parse(await ejecutar("INSTAGRAM_GET_USER_INFO", { cuenta })) as Record<string, unknown>;
    const p = (d.data && typeof d.data === "object" ? d.data : d) as Record<string, unknown>;
    return {
      cuenta,
      usuario: typeof p.username === "string" ? p.username : undefined,
      nombre: typeof p.name === "string" ? p.name : undefined,
      seguidores: typeof p.followers_count === "number" ? p.followers_count : undefined,
      foto: typeof p.profile_picture_url === "string" ? p.profile_picture_url : undefined,
    };
  } catch (e) {
    return { cuenta, error: e instanceof Error ? e.message.slice(0, 200) : "No se pudo leer el perfil." };
  }
}

/** Enlace para que el usuario conecte (con su propio login) otra cuenta de Instagram. */
export async function enlaceConectarInstagram(): Promise<string> {
  const configs = await api<{ items?: { id: string; toolkit?: { slug?: string } }[] }>("/auth_configs?toolkit_slug=instagram");
  let authConfigId = configs.items?.find((c) => c.toolkit?.slug === "instagram")?.id;
  if (!authConfigId) {
    const creada = await api<{ auth_config?: { id?: string } }>("/auth_configs", {
      method: "POST",
      body: JSON.stringify({ toolkit: { slug: "instagram" }, auth_config: { type: "use_composio_managed_auth", name: "Instagram Intrebu" } }),
    });
    authConfigId = creada.auth_config?.id;
  }
  if (!authConfigId) throw new ComposioError("No se pudo preparar la conexión de Instagram en Composio.");
  const link = await api<{ redirect_url?: string }>("/connected_accounts/link", {
    method: "POST",
    body: JSON.stringify({ auth_config_id: authConfigId, user_id: USUARIO }),
  });
  if (!link.redirect_url) throw new ComposioError("Composio no devolvió el enlace de conexión.");
  return link.redirect_url;
}

// ── Herramientas ───────────────────────────────────────────────────────────

export interface Herramienta {
  name: string;
  description: string;
  input_schema: { type: "object"; properties: Record<string, unknown>; required?: string[] };
}

/** Quita claves de esquema que no aportan al modelo (title, default: null, nullable). */
function limpiar(o: unknown): unknown {
  if (Array.isArray(o)) return o.map(limpiar);
  if (!o || typeof o !== "object") return o;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (k === "title" || k === "nullable" || (k === "default" && v === null)) continue;
    out[k] = limpiar(v);
  }
  return out;
}

let cache: { en: number; lista: Herramienta[] } | null = null;

export async function herramientasInstagram(): Promise<Herramienta[]> {
  if (cache && Date.now() - cache.en < 60 * 60_000) return cache.lista;
  const j = await api<{ items?: { slug: string; description?: string; input_parameters?: Record<string, unknown>; is_deprecated?: boolean }[] }>(
    "/tools?toolkit_slug=instagram&limit=100",
  );
  const lista = (j.items ?? [])
    .filter((t) => !t.is_deprecated)
    .map((t) => {
      const schema = limpiar(t.input_parameters ?? {}) as { properties?: Record<string, unknown>; required?: string[] };
      const confirma = REQUIEREN_CONFIRMACION.has(t.slug);
      return {
        name: t.slug,
        description:
          (t.description ?? t.slug) +
          (confirma ? " IMPORTANTE: esta acción no se ejecuta al llamarla; queda pendiente hasta que el usuario pulse Confirmar en el chat." : ""),
        input_schema: {
          type: "object" as const,
          properties: {
            cuenta: { type: "string", description: "connected_account_id (ca_…) de la cuenta de Instagram, de instagram_cuentas." },
            ...(schema.properties ?? {}),
          },
          required: ["cuenta", ...(schema.required ?? [])],
        },
      };
    });
  cache = { en: Date.now(), lista };
  return lista;
}

export async function ejecutar(slug: string, args: Record<string, unknown>): Promise<string> {
  const { cuenta, ...argumentos } = args as { cuenta?: string } & Record<string, unknown>;
  const cuentas = await cuentasInstagram();
  const c = cuentas.find((x) => x.id === cuenta);
  if (!c) throw new ComposioError(`La cuenta ${cuenta ?? "(vacía)"} no está conectada. Usa instagram_cuentas para ver las disponibles.`);
  const r = await api<{ data?: unknown; error?: string | null; successful?: boolean }>(`/tools/execute/${encodeURIComponent(slug)}`, {
    method: "POST",
    body: JSON.stringify({ connected_account_id: c.id, user_id: c.userId, arguments: argumentos }),
  });
  if (r.successful === false) throw new ComposioError(r.error || "La herramienta falló sin detalle.");
  const texto = JSON.stringify(r.data ?? {});
  return texto.length > MAX_RESULTADO ? `${texto.slice(0, MAX_RESULTADO)}… [recortado]` : texto;
}

// ── Acciones pendientes de confirmación ────────────────────────────────────

export interface Pendiente {
  slug: string;
  args: Record<string, unknown>;
  resumen: string;
  expira: number;
}

const g = globalThis as unknown as { __pendientesIG?: Map<string, Pendiente> };
const pendientes = (g.__pendientesIG ??= new Map());

export function guardarPendiente(slug: string, args: Record<string, unknown>, resumen: string): string {
  for (const [k, p] of pendientes) if (p.expira < Date.now()) pendientes.delete(k);
  const id = randomUUID();
  pendientes.set(id, { slug, args, resumen, expira: Date.now() + 60 * 60_000 });
  return id;
}

/** Saca la acción de la lista (se ejecuta o se cancela una sola vez). */
export function tomarPendiente(id: string): Pendiente | null {
  const p = pendientes.get(id);
  pendientes.delete(id);
  return p && p.expira >= Date.now() ? p : null;
}

const VERBO: Record<string, string> = {
  INSTAGRAM_CREATE_POST: "Publicar en Instagram",
  INSTAGRAM_REPLY_TO_COMMENT: "Responder un comentario",
  INSTAGRAM_SEND_TEXT_MESSAGE: "Enviar un DM",
  INSTAGRAM_SEND_IMAGE: "Enviar una imagen por DM",
};

export function resumirAccion(slug: string, args: Record<string, unknown>): string {
  const texto = (args.message ?? args.text ?? args.image_url ?? args.creation_id ?? "") as string;
  return `${VERBO[slug] ?? slug}${texto ? `: «${String(texto).slice(0, 400)}»` : ""}`;
}
