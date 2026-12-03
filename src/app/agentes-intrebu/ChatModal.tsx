"use client";

/**
 * El chat con un agente, con el aspecto "2077" del chat de AgentesIA.
 * El cerebro es Claude (/api/chat), la voz ElevenLabs (/api/tts) y el dictado
 * el reconocimiento de voz del navegador. El historial vive en este navegador.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { areaDe, type Tenant } from "./equipo";
import { FICHAS } from "./fichas";
import { PanelVoz, useLlamada } from "./VozEnVivo";

interface Mensaje {
  role: "user" | "assistant";
  content: string;
  at: number;
  error?: boolean;
  /** Turno de una llamada de voz en vivo (ElevenLabs), no del chat escrito. */
  voz?: boolean;
}

// Un atajo por habilidad, para arrancar con un clic.
const POR_HABILIDAD: [string, string][] = [
  ["gestionaInstagram", "Cómo van mis cuentas de Instagram"],
  ["recepcion", "Qué WhatsApps y llamadas han llegado hoy"],
  ["revisaInstagram", "Revisa los comentarios y DMs de Instagram"],
  ["publicaInstagram", "Prepara un reel de la oficina para Instagram"],
  ["prospecta", "Busca 5 clínicas dentales en Miami"],
  ["crm", "Cómo va el pipeline del CRM esta semana"],
  ["agenda", "Qué tenemos en la agenda esta semana"],
  ["diagramas", "Dibuja el flujo del proceso de ventas"],
  ["documentos", "Hazme un PDF con el resumen del día"],
  ["lovable", "Arma un mockup de landing para un restaurante"],
  ["correo", "Redacta un correo de seguimiento a un cliente"],
  ["web", "Publica una propuesta web de ejemplo"],
];
const GENERICOS = ["Qué puedes hacer por mí", "Resume lo que hiciste hoy"];
const MAX_CHIPS = 4;
const MAX_ADJUNTO = 100_000;

const NOMBRE_MODELO: Record<string, string> = {
  "claude-opus-5-5": "Claude Opus 5.5",
  "claude-sonnet-5-5": "Claude Sonnet 5.5",
  "claude-haiku-5-5": "Claude Haiku 5.5",
  "claude-fable-5-2": "Claude Fable 5.2",
};

function hora(ts: number) {
  return new Date(ts).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit", hour12: true }).toUpperCase();
}

// Acciones de Instagram que esperan el visto bueno: ⟦CONFIRMAR|id|resumen⟧ en el texto del agente.
const MARCA = /⟦CONFIRMAR\|([^|⟧]+)\|([^⟧]*)⟧/g;

/** Texto para el modelo y la voz: las marcas pendientes se vuelven una nota legible. */
function sinMarcas(t: string) {
  return t.replace(MARCA, (_, _id: string, r: string) => `[Acción pendiente de confirmar: ${decodeURIComponent(r)}]`);
}

function claveHistorial(id: string) {
  return `intrebu-chat:${id}`;
}

// Tipos mínimos del dictado del navegador (Chrome/Safari los exponen con prefijo).
interface Reconocedor {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
}

export function ChatModal({
  agente,
  avatar,
  abrirVoz,
  onClose,
}: {
  agente: Tenant;
  avatar: string | null;
  abrirVoz?: boolean;
  onClose: () => void;
}) {
  const ficha = FICHAS[agente.id];
  const rol = ficha?.rol ?? areaDe(agente);
  const habilidades = ficha?.habilidades ?? [];
  const chips = [...POR_HABILIDAD.filter(([h]) => habilidades.includes(h)).map(([, t]) => t), ...GENERICOS].slice(0, MAX_CHIPS);

  const saludo = useCallback(
    (): Mensaje => ({ role: "assistant", content: `¡Hey! Soy ${agente.name}, ${rol}. Dime qué necesitas.`, at: Date.now() }),
    [agente.name, rol],
  );

  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [modelo, setModelo] = useState<string>("");
  const [vozOn, setVozOn] = useState(false);
  const [dictando, setDictando] = useState(false);
  const [adjunto, setAdjunto] = useState<{ nombre: string; contenido: string } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [panelVoz, setPanelVoz] = useState(Boolean(abrirVoz));
  const [agenteVoz, setAgenteVoz] = useState<{ id: string; nombre: string } | null>(null);
  const [vozLectura, setVozLectura] = useState("");

  // Cada turno de la llamada en vivo queda escrito en el chat.
  const llamada = useLlamada(agente.id, (role, content) =>
    setMensajes((ms) => [...ms, { role, content, at: Date.now(), voz: true }]),
  );
  const enLlamada = llamada.estado !== "parado";

  const streamRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recRef = useRef<Reconocedor | null>(null);

  // Historial guardado en este navegador.
  useEffect(() => {
    try {
      const guardado = JSON.parse(localStorage.getItem(claveHistorial(agente.id)) ?? "null") as Mensaje[] | null;
      setMensajes(guardado?.length ? guardado : [saludo()]);
    } catch {
      setMensajes([saludo()]);
    }
    fetch("/api/config")
      .then((r) => r.json())
      .then((c) => {
        setModelo(c.anthropic?.modelo ?? "");
        setVozLectura((c.vocesAgente?.[agente.id] as string | undefined) ?? "");
        const idVoz = c.agentesVoz?.[agente.id] as string | undefined;
        if (idVoz) setAgenteVoz({ id: idVoz, nombre: idVoz });
        // El nombre legible sale de la lista de la cuenta (si la llave lo permite).
        if (idVoz)
          fetch("/api/eleven/agentes")
            .then((r) => (r.ok ? r.json() : null))
            .then((j) => {
              const a = j?.agentes?.find((x: { id: string }) => x.id === idVoz);
              if (a) setAgenteVoz(a);
            })
            .catch(() => {});
      })
      .catch(() => {});
    textareaRef.current?.focus();
  }, [agente.id, saludo]);

  useEffect(() => {
    if (mensajes.length) localStorage.setItem(claveHistorial(agente.id), JSON.stringify(mensajes.filter((m) => !m.error)));
    streamRef.current?.scrollTo({ top: streamRef.current.scrollHeight });
  }, [mensajes, agente.id]);

  // Esc cierra; al cerrar se corta todo lo que esté sonando o pensando.
  // onClose va por ref: la torre se repinta con cada evento en vivo y una
  // función nueva en cada render volvería a correr esta limpieza a mitad de respuesta.
  const cerrarRef = useRef(onClose);
  cerrarRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && cerrarRef.current();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      abortRef.current?.abort();
      audioRef.current?.pause();
      recRef.current?.stop();
    };
  }, []);

  const hablar = useCallback(
    async (contenido: string) => {
      try {
        const r = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ agentId: agente.id, text: contenido }),
        });
        if (!r.ok) {
          const j = await r.json().catch(() => ({}));
          setAviso(j.error ?? "No se pudo generar la voz.");
          return;
        }
        const url = URL.createObjectURL(await r.blob());
        audioRef.current?.pause();
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => URL.revokeObjectURL(url);
        await audio.play();
      } catch {
        setAviso("No se pudo reproducir la voz.");
      }
    },
    [agente.id],
  );

  const enviar = useCallback(
    async (entrada?: string) => {
      const base = (entrada ?? texto).trim();
      if ((!base && !adjunto) || pensando) return;
      const contenido = adjunto ? `${base}\n\n--- Archivo adjunto: ${adjunto.nombre} ---\n${adjunto.contenido}` : base;
      const propio: Mensaje = { role: "user", content: contenido, at: Date.now() };
      const historia = [...mensajes.filter((m) => !m.error), propio];
      setMensajes([...historia, { role: "assistant", content: "", at: Date.now() }]);
      setTexto("");
      setAdjunto(null);
      setAviso(null);
      setPensando(true);

      const ctrl = new AbortController();
      abortRef.current = ctrl;
      let acumulado = "";
      try {
        const r = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ agentId: agente.id, messages: historia.map(({ role, content }) => ({ role, content: sinMarcas(content) })) }),
          signal: ctrl.signal,
        });
        if (!r.ok || !r.body) {
          const j = await r.json().catch(() => ({}));
          throw new Error(j.error ?? `Error ${r.status}`);
        }
        const lector = r.body.getReader();
        const dec = new TextDecoder();
        for (;;) {
          const { done, value } = await lector.read();
          if (done) break;
          acumulado += dec.decode(value, { stream: true });
          const parcial = acumulado;
          setMensajes((ms) => [...ms.slice(0, -1), { ...ms[ms.length - 1], content: parcial }]);
        }
        if (vozOn && acumulado.trim()) void hablar(sinMarcas(acumulado));
      } catch (e) {
        if (ctrl.signal.aborted) return;
        const msg = e instanceof Error ? e.message : "No se pudo conectar.";
        setMensajes((ms) => [...ms.slice(0, -1), { role: "assistant", content: msg, at: Date.now(), error: true }]);
      } finally {
        setPensando(false);
        abortRef.current = null;
      }
    },
    [texto, adjunto, pensando, mensajes, agente.id, vozOn, hablar],
  );

  const [resolviendo, setResolviendo] = useState<string | null>(null);
  const resolver = async (accionId: string, aceptar: boolean) => {
    setResolviendo(accionId);
    let nota: string;
    try {
      const r = await fetch("/api/composio/confirmar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: accionId, aceptar }),
      });
      const j = (await r.json()) as { ok: boolean; mensaje: string };
      nota = `${j.ok ? (aceptar ? "✅" : "✖") : "⚠️"} ${j.mensaje}`;
    } catch {
      nota = "⚠️ No se pudo conectar para confirmar la acción.";
    }
    setMensajes((ms) =>
      ms.map((m) => (m.content.includes(accionId) ? { ...m, content: m.content.replace(new RegExp(`⟦CONFIRMAR\\|${accionId}\\|[^⟧]*⟧`), `[${nota}]`) } : m)),
    );
    setResolviendo(null);
  };

  const pintar = (contenido: string) => {
    const partes: ReactNode[] = [];
    let ultimo = 0;
    for (const m of contenido.matchAll(MARCA)) {
      partes.push(contenido.slice(ultimo, m.index));
      const [, accionId, resumen] = m;
      partes.push(
        <span key={accionId} className="chat-2077__accion">
          <b>⏳ Pendiente:</b> {decodeURIComponent(resumen)}
          <span className="chat-2077__accion-botones">
            <button disabled={resolviendo === accionId} onClick={() => void resolver(accionId, true)}>✅ CONFIRMAR</button>
            <button disabled={resolviendo === accionId} onClick={() => void resolver(accionId, false)}>✖ CANCELAR</button>
          </span>
        </span>,
      );
      ultimo = (m.index ?? 0) + m[0].length;
    }
    partes.push(contenido.slice(ultimo));
    return partes;
  };

  const purgar = () => {
    abortRef.current?.abort();
    audioRef.current?.pause();
    localStorage.removeItem(claveHistorial(agente.id));
    setMensajes([saludo()]);
    setPensando(false);
  };

  const dictar = () => {
    if (dictando) {
      recRef.current?.stop();
      return;
    }
    const w = window as unknown as { SpeechRecognition?: new () => Reconocedor; webkitSpeechRecognition?: new () => Reconocedor };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      setAviso("Este navegador no permite dictar. Prueba con Chrome.");
      return;
    }
    const rec = new Ctor();
    rec.lang = "es-ES";
    rec.interimResults = true;
    rec.continuous = false;
    const previo = texto ? `${texto} ` : "";
    rec.onresult = (e) => {
      let dicho = "";
      for (let i = 0; i < e.results.length; i++) dicho += e.results[i][0].transcript;
      setTexto(previo + dicho);
    };
    rec.onend = () => setDictando(false);
    rec.onerror = () => {
      setDictando(false);
      setAviso("No se pudo usar el micrófono.");
    };
    recRef.current = rec;
    setDictando(true);
    rec.start();
  };

  const adjuntar = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > MAX_ADJUNTO) {
      setAviso("El archivo es muy grande (máximo 100 KB de texto).");
      return;
    }
    const contenido = await f.text();
    setAdjunto({ nombre: f.name, contenido });
  };

  const ultimo = mensajes[mensajes.length - 1];

  return (
    <div className="modal-fondo pixel-ui" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="chat-2077" role="dialog" aria-label={`Chat con ${agente.name}`}>
        <div className="chat-2077__hud">
          <span>
            <b>▶ ENLACE</b> // {areaDe(agente).toUpperCase()} · MODELO: <b>{NOMBRE_MODELO[modelo] ?? (modelo || "—")}</b>
          </span>
          <span>
            HABILIDADES: <b>{habilidades.length}</b> · VOZ: <b>{enLlamada ? "EN VIVO" : vozOn ? "SÍ" : "NO"}</b>
          </span>
        </div>

        <div className="chat-2077__header">
          <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
            <div className="chat-2077__avatar">{avatar && <img src={avatar} alt="" />}</div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span className="chat-2077__name">{agente.name}</span>
                <span className="chat-2077__badge">{areaDe(agente)}</span>
              </div>
              <div className="chat-2077__role">{rol}</div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
            <div className={`chat-2077__pulse${pensando ? " chat-2077__pulse--vivo" : ""}`} aria-hidden>
              <span /><span /><span /><span /><span />
            </div>
            {agenteVoz && (
              <button
                className={`chat-2077__tool chat-2077__llamar${enLlamada ? " chat-2077__llamar--on" : ""}`}
                disabled={llamada.estado === "conectando"}
                onClick={() => void (enLlamada ? llamada.colgar() : llamada.llamar())}
                title={enLlamada ? "Colgar" : `Hablar en vivo con ${agente.name} (ElevenLabs)`}
              >
                {llamada.estado === "conectando" ? "CONECTANDO…" : enLlamada ? "■ COLGAR" : "📞 LLAMAR"}
              </button>
            )}
            <button
              className={`chat-2077__tool${panelVoz ? " chat-2077__tool--on" : ""}`}
              onClick={() => setPanelVoz((v) => !v)}
              title="Configurar el agente de voz de ElevenLabs"
            >
              ⚙ VOZ
            </button>
            <button className="chat-2077__tool" onClick={purgar} title="Borrar la conversación">PURGAR</button>
            <button className="chat-2077__close" onClick={onClose} aria-label="Cerrar">✕</button>
          </div>
        </div>

        {panelVoz && (
          <PanelVoz
            agente={agente}
            rol={rol}
            asignado={agenteVoz}
            onAsignado={(a) => {
              setAgenteVoz(a);
              if (!a) void llamada.colgar();
            }}
            vozLectura={vozLectura}
            onVozLectura={setVozLectura}
          />
        )}
        {enLlamada && (
          <div className="voz-barra">
            <span className={`voz-barra__punto voz-barra__punto--${llamada.estado}`} />
            {{ conectando: "Conectando…", hablando: `${agente.name} está hablando`, escuchando: "Te escucha… habla cuando quieras" }[llamada.estado as "conectando" | "hablando" | "escuchando"]}
            <span className="voz-barra__via">vía {agenteVoz?.nombre}</span>
          </div>
        )}
        {llamada.error && <div className="chat-2077__adjunto" style={{ color: "#ffb3c7" }}>📞 {llamada.error}</div>}
        <div className="chat-2077__stream" ref={streamRef}>
          {mensajes.map((m, i) => {
            const yo = m.role === "user";
            const clase = `chat-2077__msg${yo ? " chat-2077__msg--yo" : ""}${m.error ? " chat-2077__msg--error" : ""}`;
            const escribiendo = pensando && m === ultimo && !yo;
            return (
              <div key={i} className={clase}>
                <div className="chat-2077__meta">
                  <b>{yo ? "TÚ" : agente.name.toUpperCase()}</b> · {hora(m.at)}{m.voz ? " · 📞 VOZ" : ""}
                </div>
                <div className="chat-2077__packet">
                  {yo ? m.content : pintar(m.content)}
                  {escribiendo && <span className="chat-2077__cursor" />}
                </div>
              </div>
            );
          })}
        </div>

        {aviso && <div className="chat-2077__adjunto" style={{ color: "#ffb3c7" }}>{aviso}</div>}
        {adjunto && (
          <div className="chat-2077__adjunto">
            📎 {adjunto.nombre}
            <button onClick={() => setAdjunto(null)} aria-label="Quitar adjunto">✕</button>
          </div>
        )}

        <div className="chat-2077__chips">
          {chips.map((c) => (
            <button key={c} disabled={pensando} onClick={() => void enviar(c)}>⚡ {c}</button>
          ))}
        </div>

        <div className="chat-2077__input">
          <button className="chat-2077__modo chat-2077__modo--on" title="Chat de texto" onClick={() => textareaRef.current?.focus()}>💬</button>
          <button className={`chat-2077__modo${dictando ? " chat-2077__modo--rec" : ""}`} title="Dictar por voz" onClick={dictar}>🎤</button>
          <button
            className={`chat-2077__modo${vozOn ? " chat-2077__modo--on" : ""}`}
            title={vozOn ? "Respuestas con voz: activado" : "Leer las respuestas en voz alta (ElevenLabs)"}
            onClick={() => {
              setVozOn((v) => !v);
              if (vozOn) audioRef.current?.pause();
            }}
          >
            🔊
          </button>
          <button className="chat-2077__clip" title="Adjuntar un archivo de texto" onClick={() => fileRef.current?.click()}>📎</button>
          <input
            ref={fileRef}
            type="file"
            accept=".txt,.md,.csv,.json,.html,.xml,text/*"
            hidden
            onChange={(e) => {
              void adjuntar(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <span className="chat-2077__prompt" aria-hidden>›</span>
          <textarea
            ref={textareaRef}
            className="chat-2077__textarea"
            rows={1}
            placeholder={`Escribe a ${agente.name} — Enter para enviar`}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void enviar();
              }
            }}
          />
          <button className="chat-2077__send" disabled={pensando || (!texto.trim() && !adjunto)} onClick={() => void enviar()}>
            ENVIAR ↵
          </button>
        </div>
      </div>
    </div>
  );
}
