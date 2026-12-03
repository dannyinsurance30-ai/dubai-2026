"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * ⚙ Ajustes → 📸 Cuentas de Instagram: conectar (login de Instagram vía
 * Composio, en otra pestaña), ver las conectadas y quitarlas. Las gestiona Paty.
 */

interface Perfil {
  cuenta: string;
  usuario?: string;
  nombre?: string;
  seguidores?: number;
  foto?: string;
  error?: string;
}

const ESPERA_MS = 3000;
const ESPERA_MAX_MS = 5 * 60_000;

export function CuentasInstagram({ hayLlave }: { hayLlave: boolean }) {
  const [cuentas, setCuentas] = useState<Perfil[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [esperando, setEsperando] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const temporizador = useRef<ReturnType<typeof setInterval> | null>(null);

  const cargar = useCallback(async () => {
    try {
      const r = await fetch("/api/composio/instagram", { cache: "no-store" });
      const j = (await r.json()) as { cuentas: Perfil[]; error?: string };
      setCuentas(j.cuentas);
      setError(j.error ?? null);
      return j.cuentas.length;
    } catch {
      setError("No se pudo consultar Composio.");
      return -1;
    }
  }, []);

  const parar = () => {
    if (temporizador.current) clearInterval(temporizador.current);
    temporizador.current = null;
    setEsperando(false);
  };

  useEffect(() => {
    if (hayLlave) void cargar();
    return parar;
  }, [hayLlave, cargar]);

  const conectar = async () => {
    // La pestaña se abre antes del fetch para que el navegador no la bloquee.
    const pestaña = window.open("about:blank", "_blank");
    setOcupado("conectar");
    setError(null);
    try {
      const r = await fetch("/api/composio/instagram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accion: "conectar" }),
      });
      const j = (await r.json()) as { url?: string; error?: string };
      if (!j.url) throw new Error(j.error ?? "Composio no devolvió el enlace.");
      if (pestaña) pestaña.location.href = j.url;
      else window.location.href = j.url;

      // Mientras el usuario inicia sesión, revisamos si ya apareció la cuenta.
      const antes = cuentas?.length ?? 0;
      const inicio = Date.now();
      setEsperando(true);
      if (temporizador.current) clearInterval(temporizador.current);
      temporizador.current = setInterval(async () => {
        const n = await cargar();
        if (n > antes || Date.now() - inicio > ESPERA_MAX_MS) parar();
      }, ESPERA_MS);
    } catch (e) {
      pestaña?.close();
      setError(e instanceof Error ? e.message : "No se pudo preparar la conexión.");
    } finally {
      setOcupado(null);
    }
  };

  const quitar = async (p: Perfil) => {
    if (!window.confirm(`¿Desconectar ${p.usuario ? "@" + p.usuario : p.cuenta}? Paty dejará de poder gestionarla.`)) return;
    setOcupado(p.cuenta);
    try {
      await fetch("/api/composio/instagram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accion: "quitar", id: p.cuenta }),
      });
      await cargar();
    } finally {
      setOcupado(null);
    }
  };

  return (
    <div className="ajustes__seccion">
      <div className="ajustes__titulo">
        <span>📸 Cuentas de Instagram</span>
        <small>{cuentas?.length ? `${cuentas.length} conectada${cuentas.length === 1 ? "" : "s"}` : "Ninguna conectada"}</small>
      </div>
      <div className="ajustes__ayuda">Las cuentas que conectes aquí las gestiona Paty desde su chat. Tienen que ser de empresa o de creador y estar vinculadas a una página de Facebook.</div>
      {!hayLlave ? (
        <p className="ajustes__ayuda">Guarda primero la llave de Composio (arriba).</p>
      ) : (
        <>
          {cuentas === null && <p className="ajustes__ayuda">Cargando…</p>}
          {cuentas?.length === 0 && !esperando && <p className="ajustes__ayuda">Todavía no hay ninguna cuenta conectada.</p>}
          {cuentas?.map((p) => (
            <div key={p.cuenta} className="ig-cuenta">
              {p.foto ? <img src={p.foto} alt="" width={32} height={32} /> : <span className="ig-cuenta__foto">📸</span>}
              <div className="ig-cuenta__datos">
                <b>{p.usuario ? `@${p.usuario}` : p.cuenta}</b>
                <span>
                  {p.error
                    ? `Conectada, pero no se pudo leer el perfil: ${p.error}`
                    : [p.nombre, p.seguidores !== undefined ? `${p.seguidores.toLocaleString("es")} seguidores` : ""].filter(Boolean).join(" · ")}
                </span>
              </div>
              <button className="chat-2077__tool" disabled={ocupado === p.cuenta} onClick={() => void quitar(p)}>QUITAR</button>
            </div>
          ))}
          {esperando && (
            <p className="ajustes__ayuda">
              ⏳ Termina el inicio de sesión en la pestaña que se abrió. La cuenta aparecerá aquí sola.{" "}
              <button className="ig-enlace" onClick={parar}>Dejar de esperar</button>
            </p>
          )}
          {error && <p className="ajustes__ayuda" style={{ color: "#ffb3c7" }}>{error}</p>}
          <div className="ajustes__acciones">
            <button className="ajustes__primario" disabled={ocupado === "conectar"} onClick={() => void conectar()}>
              {ocupado === "conectar" ? "PREPARANDO…" : "+ CONECTAR INSTAGRAM"}
            </button>
            <button className="chat-2077__tool" onClick={() => void cargar()}>ACTUALIZAR</button>
          </div>
        </>
      )}
    </div>
  );
}
