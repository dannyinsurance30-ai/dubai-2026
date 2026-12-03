import { NextResponse } from "next/server";
import { leerConfig } from "@/lib/config";
import {
  ComposioError,
  cuentasInstagram,
  enlaceConectarInstagram,
  limpiarIntentosInstagram,
  perfilInstagram,
  quitarCuenta,
} from "@/lib/composio";

/** Cuentas de Instagram conectadas a Composio, para la sección de Ajustes. */
export async function GET() {
  if (!leerConfig().composioKey) return NextResponse.json({ hayLlave: false, cuentas: [] });
  try {
    const cuentas = await cuentasInstagram();
    const perfiles = await Promise.all(cuentas.map((c) => perfilInstagram(c.id)));
    return NextResponse.json({ hayLlave: true, cuentas: perfiles });
  } catch (e) {
    const msg = e instanceof ComposioError ? e.message : "No se pudo conectar con Composio.";
    return NextResponse.json({ hayLlave: true, cuentas: [], error: msg });
  }
}

/** { accion: "conectar" } → enlace de login · { accion: "quitar", id } → desconecta la cuenta. */
export async function POST(req: Request) {
  const body = (await req.json()) as { accion?: string; id?: string };
  try {
    if (body.accion === "conectar") {
      await limpiarIntentosInstagram();
      return NextResponse.json({ url: await enlaceConectarInstagram() });
    }
    if (body.accion === "quitar" && body.id) {
      await quitarCuenta(body.id);
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Acción no válida." }, { status: 400 });
  } catch (e) {
    const msg = e instanceof ComposioError ? e.message : "No se pudo conectar con Composio.";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
