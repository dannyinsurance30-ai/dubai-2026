"use client";

/**
 * Ajustes de la oficina: las llaves de Claude (cerebro), ElevenLabs (voz) y
 * Composio (herramientas), cada una con su prueba. Las llaves se guardan en el
 * servidor y aquí solo se ven enmascaradas.
 */

import { useEffect, useRef, useState } from "react";
import { CuentasInstagram } from "./CuentasInstagram";
import { VocesEquipo } from "./VocesEquipo";

type Servicio = "anthropic" | "eleven" | "composio";
interface Estado {
  anthropic: { llave: string | null; modelo: string; modelos: string[] };
  eleven: { llave: string | null; voz: string };
  composio: { llave: string | null };
  agentesVoz: Record<string, string>;
  vocesAgente: Record<string, string>;
}
type Prueba = { ok: boolean; mensaje: string } | "probando" | null;

const NOMBRE_MODELO: Record<string, string> = {
  "claude-opus-5-5": "Claude Opus 5.5 — el más capaz (recomendado)",
  "claude-sonnet-5-5": "Claude Sonnet 5.5 — rápido y equilibrado",
  "claude-haiku-5-5": "Claude Haiku 5.5 — el más barato",
  "claude-fable-5-2": "Claude Fable 5.2 — el más potente y caro",
};

export function AjustesModal({ onClose, onCrearVoz }: { onClose: () => void; onCrearVoz: (agenteId: string) => void }) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [llaves, setLlaves] = useState<Record<Servicio, string>>({ anthropic: "", eleven: "", composio: "" });
  const [modelo, setModelo] = useState("");
  const [voz, setVoz] = useState("");
  const [pruebas, setPruebas] = useState<Record<Servicio, Prueba>>({ anthropic: null, eleven: null, composio: null });
  const [guardando, setGuardando] = useState<Servicio | null>(null);

  const cerrarRef = useRef(onClose);
  cerrarRef.current = onClose;
  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((e: Estado) => {
        setEstado(e);
        setModelo(e.anthropic.modelo);
        setVoz(e.eleven.voz);
      })
      .catch(() => {});
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && cerrarRef.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const probar = async (s: Servicio) => {
    setPruebas((p) => ({ ...p, [s]: "probando" }));
    try {
      const r = await fetch("/api/config/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ servicio: s, llave: llaves[s] || undefined, modelo: s === "anthropic" ? modelo : undefined, voz: s === "eleven" ? voz : undefined }),
      });
      const res = (await r.json()) as { ok: boolean; mensaje: string };
      setPruebas((p) => ({ ...p, [s]: res }));
      return res.ok;
    } catch {
      setPruebas((p) => ({ ...p, [s]: { ok: false, mensaje: "No se pudo hacer la prueba." } }));
      return false;
    }
  };

  // Guardar prueba primero: una llave que no funciona no se guarda.
  const guardar = async (s: Servicio) => {
    setGuardando(s);
    try {
      if (!(await probar(s))) return;
      const cuerpo: Record<string, string> = {};
      if (llaves[s]) cuerpo[{ anthropic: "anthropicKey", eleven: "elevenKey", composio: "composioKey" }[s]] = llaves[s];
      if (s === "anthropic") cuerpo.anthropicModel = modelo;
      if (s === "eleven") cuerpo.elevenVoz = voz;
      const r = await fetch("/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
      if (r.ok) {
        setEstado(await r.json());
        setLlaves((l) => ({ ...l, [s]: "" }));
        setPruebas((p) => ({ ...p, [s]: { ok: true, mensaje: `${(p[s] as { mensaje: string }).mensaje} Guardado.` } }));
      }
    } finally {
      setGuardando(null);
    }
  };

  const borrar = async (s: Servicio) => {
    const campo = { anthropic: "anthropicKey", eleven: "elevenKey", composio: "composioKey" }[s];
    const r = await fetch("/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [campo]: "" }) });
    if (r.ok) setEstado(await r.json());
    setPruebas((p) => ({ ...p, [s]: null }));
  };

  const etiquetaPrueba = (p: Prueba) => {
    if (!p) return null;
    if (p === "probando") return <span className="ajustes__estado ajustes__estado--espera">Probando…</span>;
    return <span className={`ajustes__estado ${p.ok ? "ajustes__estado--ok" : "ajustes__estado--mal"}`}>{p.ok ? "✓" : "✕"} {p.mensaje}</span>;
  };

  const seccion = (s: Servicio, titulo: string, para: string, ayuda: React.ReactNode, extra?: React.ReactNode) => {
    const guardada = estado?.[s].llave;
    const ocupado = guardando === s || pruebas[s] === "probando";
    return (
      <div className="ajustes__seccion">
        <div className="ajustes__titulo">
          <span>{titulo}</span>
          <small>{guardada ? `Guardada: ${guardada}` : "Sin configurar"}</small>
        </div>
        <div className="ajustes__ayuda">{para} {ayuda}</div>
        <label className="ajustes__campo">
          API key
          <input
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={guardada ? "Deja vacío para mantener la guardada" : "Pega aquí tu llave"}
            value={llaves[s]}
            onChange={(e) => setLlaves((l) => ({ ...l, [s]: e.target.value }))}
          />
        </label>
        {extra}
        <div className="ajustes__acciones">
          <button className="chat-2077__tool" disabled={ocupado || (!llaves[s] && !guardada)} onClick={() => void probar(s)}>PROBAR</button>
          <button className="ajustes__primario" disabled={ocupado || (!llaves[s] && !guardada)} onClick={() => void guardar(s)}>PROBAR Y GUARDAR</button>
          {guardada && <button className="chat-2077__tool" disabled={ocupado} onClick={() => void borrar(s)}>BORRAR</button>}
          {etiquetaPrueba(pruebas[s])}
        </div>
      </div>
    );
  };

  return (
    <div className="modal-fondo pixel-ui" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="chat-2077" role="dialog" aria-label="Ajustes de la oficina">
        <div className="chat-2077__hud">
          <span><b>▶ AJUSTES</b> // INTREBU HQ · CONEXIONES</span>
          <span>LAS LLAVES SE GUARDAN EN ESTE SERVIDOR</span>
        </div>
        <div className="chat-2077__header">
          <div>
            <div className="chat-2077__name">Configuración</div>
            <div className="chat-2077__role">El cerebro, la voz y las herramientas de los agentes.</div>
          </div>
          <button className="chat-2077__close" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>
        <div className="ajustes__lista">
          {seccion(
            "anthropic",
            "🧠 Claude — cerebro",
            "Con esta llave piensan y responden los agentes en el chat.",
            <>Créala en <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">platform.claude.com</a>.</>,
            <label className="ajustes__campo">
              Modelo
              <select value={modelo} onChange={(e) => setModelo(e.target.value)}>
                {(estado?.anthropic.modelos ?? []).map((m) => (
                  <option key={m} value={m}>{NOMBRE_MODELO[m] ?? m}</option>
                ))}
              </select>
            </label>,
          )}
          {seccion(
            "eleven",
            "🔊 ElevenLabs — voz",
            "Lee en voz alta las respuestas (🔊) y permite hablar en vivo (📞). La voz y el agente de cada uno se eligen abajo, en «Voz de cada agente».",
            <>Créala en <a href="https://elevenlabs.io/app/settings/api-keys" target="_blank" rel="noreferrer">elevenlabs.io</a>.</>,
            <label className="ajustes__campo">
              Voz por defecto (ID de voz, opcional: la usan los agentes sin voz propia)
              <input type="text" spellCheck={false} placeholder="p. ej. 21m00Tcm4TlvDq8ikWAM" value={voz} onChange={(e) => setVoz(e.target.value)} />
            </label>,
          )}
          <VocesEquipo
            hayLlave={Boolean(estado?.eleven.llave)}
            vocesIni={estado?.vocesAgente ?? {}}
            agentesIni={estado?.agentesVoz ?? {}}
            onCrear={onCrearVoz}
          />
          {seccion(
            "composio",
            "🔌 Composio — herramientas",
            "Conecta los agentes con Gmail, Instagram, CRM y más de 1.000 apps.",
            <>Créala en <a href="https://platform.composio.dev" target="_blank" rel="noreferrer">platform.composio.dev</a> → Settings → API Keys.</>,
          )}
          <CuentasInstagram hayLlave={Boolean(estado?.composio.llave)} />
        </div>
      </div>
    </div>
  );
}
