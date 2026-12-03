import { NextResponse } from "next/server";
import { ComposioError, ejecutar, tomarPendiente } from "@/lib/composio";

/** El usuario confirma (o cancela) una acción de Instagram que preparó un agente. */
export async function POST(req: Request) {
  const body = (await req.json()) as { id?: string; aceptar?: boolean };
  const p = body.id ? tomarPendiente(body.id) : null;
  if (!p) return NextResponse.json({ ok: false, mensaje: "Esta acción ya no está pendiente (caducó o ya se resolvió)." });
  if (!body.aceptar) return NextResponse.json({ ok: true, mensaje: `Cancelado: ${p.resumen}` });
  try {
    const resultado = await ejecutar(p.slug, p.args);
    return NextResponse.json({ ok: true, mensaje: `Hecho: ${p.resumen}`, resultado: resultado.slice(0, 500) });
  } catch (e) {
    const msg = e instanceof ComposioError ? e.message : "No se pudo conectar con Composio.";
    return NextResponse.json({ ok: false, mensaje: `Falló: ${p.resumen}. ${msg}` });
  }
}
