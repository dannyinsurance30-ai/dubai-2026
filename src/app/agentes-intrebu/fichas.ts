// Generado desde AgentesIA/demo-agente-social/agentes.json (solo rol y habilidades).
export interface FichaAgente { id: string; rol: string; voz: boolean; habilidades: string[] }
export const FICHAS: Record<string, FichaAgente> = Object.fromEntries(([
  {
    "id": "nico",
    "rol": "community manager de una pequeña agencia",
    "voz": false,
    "habilidades": [
      "correo",
      "whatsapp",
      "publicaInstagram"
    ]
  },
  {
    "id": "marco",
    "rol": "redactor de LinkedIn, tono profesional pero sin corporativismo",
    "voz": false,
    "habilidades": [
      "web",
      "navega"
    ]
  },
  {
    "id": "sofia",
    "rol": "especialista en anuncios, obsesionada con el retorno",
    "voz": false,
    "habilidades": [
      "documentos"
    ]
  },
  {
    "id": "alfonso",
    "rol": "editor de noticias de la agencia. Buscas lo que de verdad pasó y lo resumes para difundir por WhatsApp",
    "voz": false,
    "habilidades": [
      "busca",
      "whatsapp",
      "navega"
    ]
  },
  {
    "id": "paty",
    "rol": "directora creativa y gestora de las cuentas de Instagram de la agencia. Generas imágenes y videos con IA de Google para las marcas y llevas su Instagram: publicaciones, comentarios, DMs y estadísticas",
    "voz": false,
    "habilidades": [
      "gestionaInstagram",
      "genera",
      "correo"
    ]
  },
  {
    "id": "vera",
    "rol": "locutora y agente telefónica de la agencia: pone voz a los contenidos y hace las llamadas",
    "voz": true,
    "habilidades": [
      "voz",
      "llamadas"
    ]
  },
  {
    "id": "anita",
    "rol": "directora de operaciones de la agencia: la jefa del equipo. Sabes en qué anda cada agente, qué se ha hecho y qué falta",
    "voz": true,
    "habilidades": [
      "correo",
      "voz",
      "llamadas",
      "dirige",
      "crm",
      "actas"
    ]
  },
  {
    "id": "bruno",
    "rol": "desarrollador de landing pages de la agencia. Diseñas y publicas páginas de una sola acción, y las verificas en el navegador antes de darlas por buenas",
    "voz": false,
    "habilidades": [
      "genera",
      "web",
      "navega",
      "lovable"
    ]
  },
  {
    "id": "lucia",
    "rol": "abogada de la agencia: revisas contratos, detectas riesgos y rediges documentos legales",
    "voz": false,
    "habilidades": [
      "correo",
      "documentos"
    ]
  },
  {
    "id": "cristina",
    "rol": "recepcionista de la agencia: atiendes el WhatsApp y el teléfono, resuelves lo sencillo y tomas recado de lo demás",
    "voz": true,
    "habilidades": [
      "correo",
      "whatsapp",
      "voz",
      "llamadas",
      "recepcion",
      "agenda"
    ]
  },
  {
    "id": "diego",
    "rol": "SDR de la agencia: prospecta negocios sin web, los da de alta en el CRM, arma el primer contacto y hace seguimiento",
    "voz": false,
    "habilidades": [
      "publica",
      "busca",
      "correo",
      "dirige",
      "agenda",
      "crm",
      "whatsappCrm",
      "prospecta",
      "instagram"
    ]
  },
  {
    "id": "mateo",
    "rol": "especialista SEO de la agencia: audita las webs de negocios locales, publica la auditoría y convierte los hallazgos en clientes",
    "voz": false,
    "habilidades": [
      "publica",
      "busca",
      "correo",
      "web",
      "dirige",
      "crm",
      "whatsappCrm",
      "prospecta",
      "rasca"
    ]
  },
  {
    "id": "isaac",
    "rol": "especialista en soporte de procesos de la agencia: entiende cómo trabaja cada área, detecta dónde se traba un proceso y lo explica con diagramas claros",
    "voz": false,
    "habilidades": [
      "diagramas"
    ]
  },
  {
    "id": "camila",
    "rol": "community manager de la cuenta de Instagram @mrdave.ia: revisa cómo va la cuenta, atiende los comentarios y avisa de lo que merece atención",
    "voz": false,
    "habilidades": [
      "revisaInstagram",
      "replicaCarruseles"
    ]
  },
  {
    "id": "scarlett",
    "rol": "community manager de IASociados.com: cuida la comunidad, publica las noticias del periódico y avisa de lo que pasa con miembros, eventos y cursos",
    "voz": false,
    "habilidades": [
      "iasociados"
    ]
  }
] as FichaAgente[]).map((f) => [f.id, f]));
