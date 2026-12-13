import { NextResponse, type NextRequest } from "next/server";

// Senha única do painel (piloto). Defina PRISMA_ADMIN_PASSWORD como Secret
// no Worker. Usuário: prisma. Sem a variável, o painel fica fechado.
export function middleware(request: NextRequest) {
  const password = process.env.PRISMA_ADMIN_PASSWORD?.trim();
  const header = request.headers.get("authorization") || "";
  const [scheme, encoded] = header.split(" ");
  let ok = false;
  if (password && scheme === "Basic" && encoded) {
    try {
      const decoded = atob(encoded);
      const sep = decoded.indexOf(":");
      const user = decoded.slice(0, sep);
      const pass = decoded.slice(sep + 1);
      ok = user === "prisma" && pass === password;
    } catch {
      ok = false;
    }
  }
  if (ok) return NextResponse.next();
  return new NextResponse("Acesso restrito. Informe usuário e senha do painel Prisma IA.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Prisma IA", charset="UTF-8"' },
  });
}

export const config = {
  // Protege o painel e as actions; libera webhooks/cron (têm segredo próprio)
  // e arquivos estáticos do Next.
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico).*)"],
};
