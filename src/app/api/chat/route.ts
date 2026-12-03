import Anthropic from "@anthropic-ai/sdk";
import { leerConfig, MODELO_POR_DEFECTO } from "@/lib/config";
import { areaDe, buscarAgente } from "@/app/agentes-intrebu/equipo";
import { FICHAS } from "@/app/agentes-intrebu/fichas";
import {
  ComposioError,
  cuentasInstagram,
  ejecutar,
  enlaceConectarInstagram,
  guardarPendiente,
  herramientasInstagram,
  REQUIEREN_CONFIRMACION,
  resumirAccion,
  type Herramienta,
} from "@/lib/composio";

/**
 * El cerebro de cada agente: Claude con el rol del agente como system prompt.
 * Responde en streaming como texto plano, para que el chat lo vaya pintando.
 */

const HABILIDAD: Record<string, string> = {
  gestionaInstagram: "gestionar las cuentas de Instagram conectadas a Composio (publicaciones, comentarios, DMs y estadísticas)",
  correo: "redactar y enviar correos",
  whatsapp: "atender y enviar WhatsApp",
  whatsappCrm: "hacer seguimiento por WhatsApp desde el CRM",
  publicaInstagram: "preparar y publicar contenido en Instagram",
  revisaInstagram: "revisar comentarios y mensajes de Instagram",
  replicaCarruseles: "replicar carruseles de Instagram",
  instagram: "trabajar con Instagram",
  web: "crear y publicar páginas web",
  navega: "navegar por internet",
  busca: "buscar información en internet",
  documentos: "redactar documentos y PDF",
  genera: "generar imágenes y video con IA",
  voz: "hablar por voz",
  llamadas: "hacer llamadas telefónicas",
  dirige: "coordinar a otros agentes",
  crm: "trabajar con el CRM",
  actas: "levantar actas de reuniones",
  recepcion: "atender la recepción (WhatsApp y teléfono)",
  agenda: "gestionar la agenda",
  prospecta: "prospectar clientes",
  rasca: "extraer datos de webs",
  publica: "publicar contenido",
  diagramas: "dibujar diagramas de procesos",
  lovable: "armar prototipos con Lovable",
  iasociados: "gestionar la comunidad de IASociados.com",
};

const MAX_MENSAJES = 40;

function systemPrompt(id: string): string | null {
  const t = buscarAgente(id);
  if (!t) return null;
  const f = FICHAS[id];
  const habilidades = (f?.habilidades ?? []).map((h) => HABILIDAD[h]).filter(Boolean);
  return [
    `Eres ${t.name}, del área de ${areaDe(t)} en INTREBU HQ, la agencia de inteligencia artificial de Intrebu. Tu rol: ${f?.rol ?? areaDe(t)}.`,
    habilidades.length ? `En la agencia te encargas de: ${habilidades.join(", ")}.` : "",
    "Hablas con el equipo de la oficina por este chat. Responde siempre en español, en primera persona, con tono cercano y profesional, y sé breve: unas pocas frases o una lista corta, salvo que te pidan algo largo.",
    gestionaInstagram(id)
      ? [
          "Tienes herramientas para las cuentas de Instagram conectadas a Composio. Empieza llamando a instagram_cuentas para saber qué cuentas hay; si no hay ninguna, usa instagram_enlace_conectar y pásale el enlace al usuario para que conecte su cuenta (debe ser de empresa o creador, vinculada a una página de Facebook).",
          "Para la mayoría de herramientas necesitas el ig_user_id: sácalo con INSTAGRAM_GET_USER_INFO de esa cuenta. Si hay varias cuentas y no está claro cuál, pregunta.",
          "Leer (perfil, publicaciones, comentarios, DMs, estadísticas) puedes hacerlo directamente. Publicar, responder comentarios y enviar DMs no se ejecuta al llamar la herramienta: queda pendiente y el usuario lo aprueba con un botón en el chat. Cuando prepares una de esas acciones, di en una frase qué vas a hacer y que falta su confirmación; nunca digas que ya está hecha.",
          "Para publicar: crea el borrador con INSTAGRAM_CREATE_MEDIA_CONTAINER (o el de carrusel) con una URL pública de la imagen o video, comprueba con INSTAGRAM_GET_POST_STATUS que está listo y después llama a INSTAGRAM_CREATE_POST.",
          "No inventes datos: si una herramienta falla, di qué falló.",
        ].join(" ")
      : "Desde este chat todavía no puedes ejecutar acciones en sistemas externos (enviar, publicar, llamar o consultar cuentas). Si te piden una, prepara todo lo que puedas (el texto, el plan, el borrador) y di con claridad qué paso falta para ejecutarla. No inventes resultados ni digas que hiciste algo que no hiciste.",
  ].filter(Boolean).join("\n\n");
}

function gestionaInstagram(id: string): boolean {
  return Boolean(FICHAS[id]?.habilidades?.includes("gestionaInstagram"));
}

const MAX_RONDAS = 12;

const PROPIAS: Herramienta[] = [
  {
    name: "instagram_cuentas",
    description: "Lista las cuentas de Instagram conectadas a Composio (connected_account_id de cada una).",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "instagram_enlace_conectar",
    description: "Genera un enlace para que el usuario conecte otra cuenta de Instagram a Composio con su propio login.",
    input_schema: { type: "object", properties: {} },
  },
];

const AVISO: Record<string, string> = {
  instagram_cuentas: "Revisando cuentas conectadas",
  instagram_enlace_conectar: "Preparando enlace de conexión",
  INSTAGRAM_GET_USER_INFO: "Leyendo el perfil",
  INSTAGRAM_GET_USER_MEDIA: "Leyendo publicaciones",
  INSTAGRAM_GET_POST_COMMENTS: "Leyendo comentarios",
  INSTAGRAM_GET_POST_INSIGHTS: "Leyendo estadísticas del post",
  INSTAGRAM_GET_USER_INSIGHTS: "Leyendo estadísticas de la cuenta",
  INSTAGRAM_LIST_ALL_CONVERSATIONS: "Leyendo DMs",
  INSTAGRAM_LIST_ALL_MESSAGES: "Leyendo mensajes",
  INSTAGRAM_GET_CONVERSATION: "Leyendo conversación",
  INSTAGRAM_CREATE_MEDIA_CONTAINER: "Creando borrador",
  INSTAGRAM_CREATE_CAROUSEL_CONTAINER: "Creando borrador de carrusel",
  INSTAGRAM_GET_POST_STATUS: "Revisando el borrador",
};

/** Ejecuta una herramienta; las que publican o escriben quedan pendientes de confirmación. */
async function usarHerramienta(nombre: string, args: Record<string, unknown>, emitir: (t: string) => void): Promise<string> {
  if (nombre === "instagram_cuentas") {
    const cuentas = await cuentasInstagram();
    return cuentas.length ? JSON.stringify(cuentas.map((c) => ({ cuenta: c.id, estado: c.estado }))) : "No hay ninguna cuenta de Instagram conectada.";
  }
  if (nombre === "instagram_enlace_conectar") return `Enlace para conectar Instagram (caduca en unos minutos): ${await enlaceConectarInstagram()}`;
  if (REQUIEREN_CONFIRMACION.has(nombre)) {
    const resumen = resumirAccion(nombre, args);
    const id = guardarPendiente(nombre, args, resumen);
    emitir(`\n⟦CONFIRMAR|${id}|${encodeURIComponent(resumen)}⟧\n`);
    return "Acción preparada y PENDIENTE: el usuario tiene que pulsar Confirmar en el chat. Todavía no está hecha.";
  }
  return ejecutar(nombre, args);
}

export async function POST(req: Request) {
  const body = (await req.json()) as { agentId?: string; messages?: { role: string; content: string }[] };
  const system = systemPrompt(body.agentId ?? "");
  if (!system) return Response.json({ error: "Agente desconocido." }, { status: 400 });

  const messages: Anthropic.MessageParam[] = (body.messages ?? [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-MAX_MENSAJES)
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));
  // La conversación tiene que empezar por el usuario.
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return Response.json({ error: "Falta el mensaje." }, { status: 400 });
  }

  const c = leerConfig();
  if (!c.anthropicKey) {
    return Response.json({ error: "Configura la llave de Claude en ⚙ Ajustes para darle cerebro a los agentes." }, { status: 412 });
  }

  const client = new Anthropic({ apiKey: c.anthropicKey });
  const conInstagram = gestionaInstagram(body.agentId ?? "") && Boolean(c.composioKey);
  let tools: Herramienta[] = [];
  if (conInstagram) {
    try {
      tools = [...PROPIAS, ...(await herramientasInstagram())];
    } catch {
      tools = PROPIAS;
    }
  }

  const ctrlAbort = new AbortController();
  const enc = new TextEncoder();
  const salida = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const emitir = (t: string) => ctrl.enqueue(enc.encode(t));
      try {
        for (let ronda = 0; ronda < MAX_RONDAS; ronda++) {
          const stream = client.beta.messages.stream(
            {
              model: c.anthropicModel || MODELO_POR_DEFECTO,
              max_tokens: 64000,
              output_config: { effort: "low" },
              // Si el modelo declina por política, la API reintenta sola con el modelo de respaldo.
              betas: ["server-side-fallback-2026-07-01"],
              fallbacks: "default",
              system,
              messages,
              ...(tools.length ? { tools } : {}),
            },
            { signal: ctrlAbort.signal },
          );
          for await (const ev of stream) {
            if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") emitir(ev.delta.text);
          }
          const final = await stream.finalMessage();
          if (final.stop_reason === "refusal") emitir("\n\n[No puedo ayudar con eso.]");
          if (final.stop_reason === "max_tokens") emitir("\n\n[Respuesta cortada por longitud.]");
          if (final.stop_reason !== "tool_use") break;

          messages.push({ role: "assistant", content: final.content as Anthropic.ContentBlockParam[] });
          const resultados: Anthropic.ToolResultBlockParam[] = [];
          for (const b of final.content) {
            if (b.type !== "tool_use") continue;
            if (!REQUIEREN_CONFIRMACION.has(b.name)) emitir(`\n🔎 ${AVISO[b.name] ?? b.name}…\n`);
            try {
              const r = await usarHerramienta(b.name, (b.input ?? {}) as Record<string, unknown>, emitir);
              resultados.push({ type: "tool_result", tool_use_id: b.id, content: r });
            } catch (e) {
              const msg = e instanceof ComposioError ? e.message : "No se pudo conectar con Composio.";
              resultados.push({ type: "tool_result", tool_use_id: b.id, content: msg, is_error: true });
            }
          }
          messages.push({ role: "user", content: resultados });
          emitir("\n");
        }
      } catch (error) {
        let msg = "No pude conectar con mi cerebro.";
        if (error instanceof Anthropic.AuthenticationError) msg = "La llave de Claude no es válida. Revísala en ⚙ Ajustes.";
        else if (error instanceof Anthropic.RateLimitError) msg = "Estoy saturado (límite de uso). Prueba en un momento.";
        else if (error instanceof Anthropic.APIError) msg = `Error de la API de Claude (${error.status}).`;
        if (!ctrlAbort.signal.aborted) emitir(`\n\n[${msg}]`);
      } finally {
        ctrl.close();
      }
    },
    cancel() {
      ctrlAbort.abort();
    },
  });

  return new Response(salida, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" } });
}
