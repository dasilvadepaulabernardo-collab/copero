/** Curated birthplace options for the new-player form and random-player generator. */
export interface PlayerOriginOption {
  city: string;
  country: string;
  /** Full value persisted as CareerState.naturalidade. */
  value: string;
}

export const PLAYER_ORIGINS: PlayerOriginOption[] = [
  { city: 'Brasília', country: 'Brasil', value: 'Brasília, Brasil' },
  { city: 'Buenos Aires', country: 'Argentina', value: 'Buenos Aires, Argentina' },
  { city: 'Londres', country: 'Inglaterra', value: 'Londres, Inglaterra' },
  { city: 'Roma', country: 'Itália', value: 'Roma, Itália' },
  { city: 'Paris', country: 'França', value: 'Paris, França' },
  { city: 'Madri', country: 'Espanha', value: 'Madri, Espanha' },
  { city: 'Berlim', country: 'Alemanha', value: 'Berlim, Alemanha' },
  { city: 'Lisboa', country: 'Portugal', value: 'Lisboa, Portugal' },
  { city: 'Amsterdã', country: 'Países Baixos', value: 'Amsterdã, Países Baixos' },
  { city: 'Bruxelas', country: 'Bélgica', value: 'Bruxelas, Bélgica' },
  { city: 'Zagreb', country: 'Croácia', value: 'Zagreb, Croácia' },
  { city: 'Berna', country: 'Suíça', value: 'Berna, Suíça' },
  { city: 'Estocolmo', country: 'Suécia', value: 'Estocolmo, Suécia' },
  { city: 'Oslo', country: 'Noruega', value: 'Oslo, Noruega' },
  { city: 'Copenhague', country: 'Dinamarca', value: 'Copenhague, Dinamarca' },
  { city: 'Ancara', country: 'Turquia', value: 'Ancara, Turquia' },
  { city: 'Rabat', country: 'Marrocos', value: 'Rabat, Marrocos' },
  { city: 'Dacar', country: 'Senegal', value: 'Dacar, Senegal' },
  { city: 'Abuja', country: 'Nigéria', value: 'Abuja, Nigéria' },
  { city: 'Acra', country: 'Gana', value: 'Acra, Gana' },
  { city: 'Yaoundé', country: 'Camarões', value: 'Yaoundé, Camarões' },
  { city: 'Tóquio', country: 'Japão', value: 'Tóquio, Japão' },
  { city: 'Seul', country: 'Coreia do Sul', value: 'Seul, Coreia do Sul' },
  { city: 'Washington, D.C.', country: 'Estados Unidos', value: 'Washington, D.C., Estados Unidos' },
  { city: 'Cidade do México', country: 'México', value: 'Cidade do México, México' },
  { city: 'Bogotá', country: 'Colômbia', value: 'Bogotá, Colômbia' },
  { city: 'Santiago', country: 'Chile', value: 'Santiago, Chile' },
  { city: 'Montevidéu', country: 'Uruguai', value: 'Montevidéu, Uruguai' },
  { city: 'Assunção', country: 'Paraguai', value: 'Assunção, Paraguai' },
  { city: 'Quito', country: 'Equador', value: 'Quito, Equador' },
  { city: 'Lima', country: 'Peru', value: 'Lima, Peru' },
  { city: 'Ottawa', country: 'Canadá', value: 'Ottawa, Canadá' },
  { city: 'Camberra', country: 'Austrália', value: 'Camberra, Austrália' },
  { city: 'Dublin', country: 'Irlanda', value: 'Dublin, Irlanda' },
  { city: 'Varsóvia', country: 'Polônia', value: 'Varsóvia, Polônia' },
  { city: 'Belgrado', country: 'Sérvia', value: 'Belgrado, Sérvia' },
  { city: 'Kyiv', country: 'Ucrânia', value: 'Kyiv, Ucrânia' },
  { city: 'Nova Deli', country: 'Índia', value: 'Nova Deli, Índia' },
  { city: 'Cairo', country: 'Egito', value: 'Cairo, Egito' },
  { city: 'Reykjavík', country: 'Islândia', value: 'Reykjavík, Islândia' },
  { city: 'Bucareste', country: 'Romênia', value: 'Bucareste, Romênia' },
];
