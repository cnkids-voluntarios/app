// Conteúdo fixo do app que a coordenação pode ajustar aqui.

// Coordenações do ministério (aparecem no cadastro). Troque pelos nomes reais.
export const COORDENACOES = [
  "Ainda não sei",
  "Berçário",
  "Maternal",
  "Primários",
  "Juniores",
  "Louvor Kids",
  "Recepção",
];

// Etapas da trilha de onboarding. "id" não pode repetir; o texto pode mudar à vontade.
export const TRILHA = [
  { id: "conheca", titulo: "Conheça o CN Kids", texto: "Missão, valores e como o ministério funciona.", link: "" },
  { id: "coordenacoes", titulo: "Nossas coordenações", texto: "Quem cuida de cada área e como falar com cada uma.", link: "" },
  { id: "entrevista", titulo: "Entrevista com a liderança", texto: "Conversa com um líder para conhecer você melhor.", link: "" },
  { id: "conduta", titulo: "Código de conduta", texto: "Leia o e-book com as condutas para servir com crianças.", link: "" },
  { id: "acompanhe", titulo: "Acompanhe um culto", texto: "Sirva junto com um voluntário experiente.", link: "" },
  { id: "boasvindas", titulo: "Boas-vindas ao time", texto: "Entrada no grupo de WhatsApp da sua coordenação.", link: "" },
];

// Perfis de acesso, do menor para o maior.
export const PERFIS = {
  voluntario: "Voluntário(a)",
  coordenador: "Coordenador(a)",
  admin: "Administrador(a)",
  superadmin: "Super administrador(a)",
};
