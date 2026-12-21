import { CLUBS, getClubById } from './clubs';
import { generatePlayerAttributes, normalizePlayerAttributes } from './playerAttributes';
import { Club, LeagueId, Position, PlayerAttributeValues, GoalkeeperPlayerAttributes, OutfieldPlayerAttributes, TransferOffer, WorldPlayerDevelopment } from './types';
import { PREMIER_LEAGUE_SQUAD_2026_27 } from './premierLeagueSquads2026_27';

export interface WorldPlayer {
  id: string;
  name: string;
  clubId: string;
  position: Position;
  age: number;
  overall: number;
  /** Saved profile attributes, generated locally when no profile exists yet. */
  playerAttributes?: PlayerAttributeValues;
  nationality: string;
  /** Salary anchors are weekly gross estimates converted to BRL; not official contract data. */
  weeklySalaryBRL?: number;
  salarySource?: 'Capology estimate' | 'SalarySport estimate';
  source: 'official-squad-2026-27' | 'cbf-2026' | 'generated-reserve';
}

export interface WorldTransferRecord {
  id: string;
  playerId: string;
  playerName: string;
  fromClubId: string;
  toClubId: string;
  season: number;
  weeklySalaryBRL: number;
  reason: string;
}

const legacyPlayers: WorldPlayer[] = [
  // Premier League 2026/27 squads. Internal overall values are game estimates, not official ratings.
  { id: 'haaland', name: 'Erling Haaland', clubId: 'manchester-city', position: 'ATA', age: 26, overall: 96, nationality: 'Noruega', weeklySalaryBRL: 3500000, source: 'official-squad-2026-27' },
  { id: 'donnarumma', name: 'Gianluigi Donnarumma', clubId: 'manchester-city', position: 'GOL', age: 27, overall: 91, nationality: 'Itália', source: 'official-squad-2026-27' },
  { id: 'ruben-dias', name: 'Rúben Dias', clubId: 'manchester-city', position: 'ZAG', age: 29, overall: 87, nationality: 'Portugal', source: 'official-squad-2026-27' },
  { id: 'gvardiol', name: 'Joško Gvardiol', clubId: 'manchester-city', position: 'ZAG', age: 24, overall: 90, nationality: 'Croácia', source: 'official-squad-2026-27' },
  { id: 'foden', name: 'Phil Foden', clubId: 'manchester-city', position: 'MEI', age: 26, overall: 88, nationality: 'Inglaterra', weeklySalaryBRL: 2070000, source: 'official-squad-2026-27' },
  { id: 'rodri', name: 'Rodri', clubId: 'barcelona', position: 'VOL', age: 30, overall: 90, nationality: 'Espanha', weeklySalaryBRL: 3280000, source: 'official-squad-2026-27' },
  { id: 'cherki', name: 'Rayan Cherki', clubId: 'manchester-city', position: 'MEI', age: 22, overall: 88, nationality: 'França', source: 'official-squad-2026-27' },
  { id: 'doku', name: 'Jérémy Doku', clubId: 'manchester-city', position: 'ATA', age: 24, overall: 88, nationality: 'Bélgica', source: 'official-squad-2026-27' },
  { id: 'semenyo', name: 'Antoine Semenyo', clubId: 'manchester-city', position: 'ATA', age: 26, overall: 87, nationality: 'Gana', source: 'official-squad-2026-27' },
  { id: 'enzo-city', name: 'Enzo Fernández', clubId: 'manchester-city', position: 'MEI', age: 25, overall: 86, nationality: 'Argentina', weeklySalaryBRL: 1850000, source: 'official-squad-2026-27' },
  { id: 'raya', name: 'David Raya', clubId: 'arsenal', position: 'GOL', age: 31, overall: 88, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'saliba', name: 'William Saliba', clubId: 'arsenal', position: 'ZAG', age: 25, overall: 88, nationality: 'França', source: 'official-squad-2026-27' },
  { id: 'gabriel-mag', name: 'Gabriel Magalhães', clubId: 'arsenal', position: 'ZAG', age: 28, overall: 89, nationality: 'Brasil', source: 'official-squad-2026-27' },
  { id: 'rice', name: 'Declan Rice', clubId: 'arsenal', position: 'VOL', age: 27, overall: 88, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'odegaard', name: 'Martin Ødegaard', clubId: 'arsenal', position: 'MEI', age: 27, overall: 92, nationality: 'Noruega', source: 'official-squad-2026-27' },
  { id: 'saka', name: 'Bukayo Saka', clubId: 'arsenal', position: 'ATA', age: 25, overall: 87, nationality: 'Inglaterra', weeklySalaryBRL: 2220000, source: 'official-squad-2026-27' },
  { id: 'gyokeres', name: 'Viktor Gyökeres', clubId: 'arsenal', position: 'ATA', age: 28, overall: 90, nationality: 'Suécia', source: 'official-squad-2026-27' },
  { id: 'zubimendi', name: 'Martín Zubimendi', clubId: 'arsenal', position: 'VOL', age: 27, overall: 90, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'alisson', name: 'Alisson Becker', clubId: 'liverpool', position: 'GOL', age: 34, overall: 87, nationality: 'Brasil', weeklySalaryBRL: 1850000, source: 'official-squad-2026-27' }, // Capology estimate: £250,000 gross/week, approximate BRL conversion.
  { id: 'van-dijk', name: 'Virgil van Dijk', clubId: 'liverpool', position: 'ZAG', age: 35, overall: 88, nationality: 'Países Baixos', weeklySalaryBRL: 2600000, source: 'official-squad-2026-27' },
  { id: 'konate', name: 'Ibrahima Konaté', clubId: 'liverpool', position: 'ZAG', age: 27, overall: 89, nationality: 'França', source: 'official-squad-2026-27' },
  { id: 'mac-allister', name: 'Alexis Mac Allister', clubId: 'liverpool', position: 'MEI', age: 27, overall: 90, nationality: 'Argentina', source: 'official-squad-2026-27' },
  { id: 'szoboszlai', name: 'Dominik Szoboszlai', clubId: 'liverpool', position: 'MEI', age: 26, overall: 91, nationality: 'Hungria', source: 'official-squad-2026-27' },
  { id: 'wirtz', name: 'Florian Wirtz', clubId: 'liverpool', position: 'MEI', age: 23, overall: 94, nationality: 'Alemanha', source: 'official-squad-2026-27' },
  { id: 'isak', name: 'Alexander Isak', clubId: 'liverpool', position: 'ATA', age: 27, overall: 87, nationality: 'Suécia', weeklySalaryBRL: 2220000, source: 'official-squad-2026-27' },
  { id: 'gakpo', name: 'Cody Gakpo', clubId: 'liverpool', position: 'ATA', age: 27, overall: 89, nationality: 'Países Baixos', source: 'official-squad-2026-27' },
  { id: 'lammens', name: 'Senne Lammens', clubId: 'manchester-united', position: 'GOL', age: 24, overall: 84, nationality: 'Bélgica', source: 'official-squad-2026-27' },
  { id: 'de-ligt', name: 'Matthijs de Ligt', clubId: 'manchester-united', position: 'ZAG', age: 27, overall: 88, nationality: 'Países Baixos', source: 'official-squad-2026-27' },
  { id: 'lisandro', name: 'Lisandro Martínez', clubId: 'manchester-united', position: 'ZAG', age: 28, overall: 87, nationality: 'Argentina', source: 'official-squad-2026-27' },
  { id: 'bruno-fernandes', name: 'Bruno Fernandes', clubId: 'manchester-united', position: 'MEI', age: 32, overall: 92, nationality: 'Portugal', source: 'official-squad-2026-27' },
  { id: 'mbeumo', name: 'Bryan Mbeumo', clubId: 'manchester-united', position: 'ATA', age: 27, overall: 89, nationality: 'Camarões', source: 'official-squad-2026-27' },
  { id: 'cunha', name: 'Matheus Cunha', clubId: 'manchester-united', position: 'ATA', age: 27, overall: 88, nationality: 'Brasil', source: 'official-squad-2026-27' },
  { id: 'sesko', name: 'Benjamin Šeško', clubId: 'manchester-united', position: 'ATA', age: 23, overall: 88, nationality: 'Eslovênia', source: 'official-squad-2026-27' },
  { id: 'palmer', name: 'Cole Palmer', clubId: 'chelsea', position: 'MEI', age: 24, overall: 93, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'caicedo', name: 'Moisés Caicedo', clubId: 'chelsea', position: 'VOL', age: 25, overall: 92, nationality: 'Equador', source: 'official-squad-2026-27' },
  { id: 'joao-pedro', name: 'João Pedro', clubId: 'chelsea', position: 'ATA', age: 25, overall: 89, nationality: 'Brasil', source: 'official-squad-2026-27' },
  { id: 'pedro-neto', name: 'Pedro Neto', clubId: 'chelsea', position: 'ATA', age: 26, overall: 88, nationality: 'Portugal', source: 'official-squad-2026-27' },
  { id: 'emiliano-martinez', name: 'Emiliano Martínez', clubId: 'chelsea', position: 'GOL', age: 34, overall: 89, nationality: 'Argentina', source: 'official-squad-2026-27' },
  { id: 'xavi-simons', name: 'Xavi Simons', clubId: 'tottenham', position: 'MEI', age: 23, overall: 90, nationality: 'Países Baixos', source: 'official-squad-2026-27' },
  { id: 'gallagher', name: 'Conor Gallagher', clubId: 'tottenham', position: 'VOL', age: 26, overall: 87, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'kulusevski', name: 'Dejan Kulusevski', clubId: 'tottenham', position: 'ATA', age: 26, overall: 89, nationality: 'Suécia', source: 'official-squad-2026-27' },
  { id: 'kudus', name: 'Mohammed Kudus', clubId: 'tottenham', position: 'ATA', age: 26, overall: 89, nationality: 'Gana', source: 'official-squad-2026-27' },
  { id: 'solanke', name: 'Dominic Solanke', clubId: 'tottenham', position: 'ATA', age: 29, overall: 87, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'pope', name: 'Nick Pope', clubId: 'newcastle', position: 'GOL', age: 34, overall: 85, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'botman', name: 'Sven Botman', clubId: 'newcastle', position: 'ZAG', age: 26, overall: 87, nationality: 'Países Baixos', source: 'official-squad-2026-27' },
  { id: 'tonali', name: 'Sandro Tonali', clubId: 'tottenham', position: 'VOL', age: 26, overall: 87, nationality: 'Itália', source: 'official-squad-2026-27' },
  { id: 'elanga', name: 'Anthony Elanga', clubId: 'newcastle', position: 'ATA', age: 24, overall: 87, nationality: 'Suécia', source: 'official-squad-2026-27' },
  { id: 'garnacho', name: 'Alejandro Garnacho', clubId: 'aston-villa', position: 'ATA', age: 22, overall: 88, nationality: 'Argentina', source: 'official-squad-2026-27' },
  { id: 'pau-torres', name: 'Pau Torres', clubId: 'aston-villa', position: 'ZAG', age: 29, overall: 88, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'kamara', name: 'Boubacar Kamara', clubId: 'aston-villa', position: 'VOL', age: 26, overall: 88, nationality: 'França', source: 'official-squad-2026-27' },
  { id: 'nicolas-jackson', name: 'Nicolas Jackson', clubId: 'aston-villa', position: 'ATA', age: 25, overall: 79, nationality: 'Senegal', source: 'official-squad-2026-27' },
  // LaLiga 2026/27 — first-team player lists published by the clubs.
  // Overall values are internal scouting estimates; squad membership and names
  // follow the official 2026/27 first-team lists checked on 19 Dec 2026.
  // Valencia CF: https://www.valenciacf.com/plantilla-primer-equipo
  { id: 'dimitrievski-valencia', name: 'Stole Dimitrievski', clubId: 'valencia', position: 'GOL', age: 32, overall: 78, nationality: 'Macedônia do Norte', source: 'official-squad-2026-27' },
  { id: 'cristian-rivero', name: 'Cristian Rivero', clubId: 'valencia', position: 'GOL', age: 28, overall: 71, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'kayne-van-oevelen', name: 'Kayne van Oevelen', clubId: 'valencia', position: 'GOL', age: 23, overall: 69, nationality: 'Países Baixos', source: 'official-squad-2026-27' },
  { id: 'copete-valencia', name: 'José Manuel Arias Copete', clubId: 'valencia', position: 'ZAG', age: 26, overall: 77, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'diakhaby-valencia', name: 'Mouctar Diakhaby', clubId: 'valencia', position: 'ZAG', age: 29, overall: 77, nationality: 'Guiné', source: 'official-squad-2026-27' },
  { id: 'cesar-tarrega', name: 'César Tárrega', clubId: 'valencia', position: 'ZAG', age: 23, overall: 77, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'justin-de-haas', name: 'Justin de Haas', clubId: 'valencia', position: 'ZAG', age: 26, overall: 75, nationality: 'Países Baixos', source: 'official-squad-2026-27' },
  { id: 'jose-gaya-valencia', name: 'José Gayà', clubId: 'valencia', position: 'ZAG', age: 31, overall: 81, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'dimitri-foulquier', name: 'Dimitri Foulquier', clubId: 'valencia', position: 'ZAG', age: 33, overall: 76, nationality: 'Guadalupe', source: 'official-squad-2026-27' },
  { id: 'jesus-vazquez-valencia', name: 'Jesús Vázquez', clubId: 'valencia', position: 'ZAG', age: 22, overall: 73, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'arnau-martinez-valencia', name: 'Arnau Martínez', clubId: 'valencia', position: 'ZAG', age: 23, overall: 79, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'pablo-maffeo', name: 'Pablo Maffeo', clubId: 'valencia', position: 'ZAG', age: 29, overall: 78, nationality: 'Argentina', source: 'official-squad-2026-27' },
  { id: 'guido-rodriguez-valencia', name: 'Guido Rodríguez', clubId: 'valencia', position: 'VOL', age: 32, overall: 82, nationality: 'Argentina', source: 'official-squad-2026-27' },
  { id: 'javi-guerra-valencia', name: 'Javi Guerra', clubId: 'valencia', position: 'VOL', age: 23, overall: 82, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'harvey-elliott-valencia', name: 'Harvey Elliott', clubId: 'valencia', position: 'MEI', age: 23, overall: 83, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'aliou-dieng', name: 'Aliou Dieng', clubId: 'valencia', position: 'VOL', age: 29, overall: 76, nationality: 'Mali', source: 'official-squad-2026-27' },
  { id: 'pepelu-valencia', name: 'Pepelu', clubId: 'valencia', position: 'VOL', age: 28, overall: 80, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'filip-ugrinic', name: 'Filip Ugrinić', clubId: 'valencia', position: 'MEI', age: 27, overall: 77, nationality: 'Suíça', source: 'official-squad-2026-27' },
  { id: 'ryunosuke-sato', name: 'Ryūnosuke Satō', clubId: 'valencia', position: 'MEI', age: 21, overall: 72, nationality: 'Japão', source: 'official-squad-2026-27' },
  { id: 'umar-sadiq-valencia', name: 'Umar Sadiq', clubId: 'valencia', position: 'ATA', age: 29, overall: 77, nationality: 'Nigéria', source: 'official-squad-2026-27' },
  { id: 'arnaut-danjuma', name: 'Arnaut Danjuma', clubId: 'valencia', position: 'ATA', age: 29, overall: 79, nationality: 'Países Baixos', source: 'official-squad-2026-27' },
  { id: 'hugo-duro-valencia', name: 'Hugo Duro', clubId: 'valencia', position: 'ATA', age: 26, overall: 81, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'luis-rioja', name: 'Luis Rioja', clubId: 'valencia', position: 'ATA', age: 32, overall: 76, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'dani-raba', name: 'Dani Raba', clubId: 'valencia', position: 'ATA', age: 31, overall: 75, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'diego-lopez-valencia', name: 'Diego López', clubId: 'valencia', position: 'ATA', age: 23, overall: 79, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'sergi-canos', name: 'Sergi Canós', clubId: 'valencia', position: 'ATA', age: 29, overall: 75, nationality: 'Espanha', source: 'official-squad-2026-27' },

  // Athletic Club 2026/27 first-team squad, from the official club roster.
  // https://www.athletic-club.eus/en/teams/athletic-club/2026-27/squad/
  { id: 'unai-simon-athletic', name: 'Unai Simón', clubId: 'athletic-bilbao', position: 'GOL', age: 29, overall: 88, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'alex-padilla-athletic', name: 'Alex Padilla', clubId: 'athletic-bilbao', position: 'GOL', age: 22, overall: 76, nationality: 'México', source: 'official-squad-2026-27' },
  { id: 'dani-vivian', name: 'Dani Vivian', clubId: 'athletic-bilbao', position: 'ZAG', age: 27, overall: 84, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'aitor-paredes', name: 'Aitor Paredes', clubId: 'athletic-bilbao', position: 'ZAG', age: 26, overall: 80, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'yeray-alvarez', name: 'Yeray Álvarez', clubId: 'athletic-bilbao', position: 'ZAG', age: 31, overall: 78, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'jesus-areso', name: 'Jesús Areso', clubId: 'athletic-bilbao', position: 'ZAG', age: 27, overall: 80, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'aymeric-laporte', name: 'Aymeric Laporte', clubId: 'athletic-bilbao', position: 'ZAG', age: 32, overall: 85, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'hugo-rincon', name: 'Hugo Rincón', clubId: 'athletic-bilbao', position: 'ZAG', age: 23, overall: 73, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'yuri-berchiche', name: 'Yuri Berchiche', clubId: 'athletic-bilbao', position: 'ZAG', age: 36, overall: 78, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'johaneko-louis-jean', name: 'Johaneko Louis-Jean', clubId: 'athletic-bilbao', position: 'ZAG', age: 21, overall: 70, nationality: 'França', source: 'official-squad-2026-27' },
  { id: 'unai-egiluz', name: 'Unai Egiluz', clubId: 'athletic-bilbao', position: 'ZAG', age: 24, overall: 71, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'benat-prados', name: 'Beñat Prados', clubId: 'athletic-bilbao', position: 'VOL', age: 25, overall: 79, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'inigo-ruiz-de-galarreta', name: 'Iñigo Ruiz de Galarreta', clubId: 'athletic-bilbao', position: 'VOL', age: 33, overall: 81, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'mikel-jauregizar', name: 'Mikel Jauregizar', clubId: 'athletic-bilbao', position: 'VOL', age: 23, overall: 81, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'benat-gerenabarrena', name: 'Beñat Gerenabarrena', clubId: 'athletic-bilbao', position: 'VOL', age: 23, overall: 72, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'oihan-sancet', name: 'Oihan Sancet', clubId: 'athletic-bilbao', position: 'MEI', age: 26, overall: 85, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'alejandro-rego', name: 'Alejandro Rego', clubId: 'athletic-bilbao', position: 'MEI', age: 22, overall: 74, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'peio-canales-athletic', name: 'Peio Canales', clubId: 'athletic-bilbao', position: 'MEI', age: 21, overall: 73, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'selton-sanchez', name: 'Selton Sánchez', clubId: 'athletic-bilbao', position: 'MEI', age: 18, overall: 70, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'alex-berenguer-athletic', name: 'Álex Berenguer', clubId: 'athletic-bilbao', position: 'ATA', age: 31, overall: 83, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'inaki-williams', name: 'Iñaki Williams', clubId: 'athletic-bilbao', position: 'ATA', age: 32, overall: 85, nationality: 'Gana', source: 'official-squad-2026-27' },
  { id: 'nico-williams-athletic', name: 'Nico Williams', clubId: 'athletic-bilbao', position: 'ATA', age: 24, overall: 88, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'gorka-guruzeta', name: 'Gorka Guruzeta', clubId: 'athletic-bilbao', position: 'ATA', age: 30, overall: 82, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'maroan-sannadi', name: 'Maroan Sannadi', clubId: 'athletic-bilbao', position: 'ATA', age: 25, overall: 78, nationality: 'Marrocos', source: 'official-squad-2026-27' },
  { id: 'nico-serrano', name: 'Nico Serrano', clubId: 'athletic-bilbao', position: 'ATA', age: 24, overall: 75, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'robert-navarro-athletic', name: 'Robert Navarro', clubId: 'athletic-bilbao', position: 'ATA', age: 24, overall: 76, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'alvaro-djalo', name: 'Álvaro Djaló', clubId: 'athletic-bilbao', position: 'ATA', age: 27, overall: 76, nationality: 'Guiné-Bissau', source: 'official-squad-2026-27' },
  { id: 'christian-imga', name: 'Christian Imga', clubId: 'athletic-bilbao', position: 'ATA', age: 18, overall: 68, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'txus-vizcay', name: 'Txus Vizcay', clubId: 'athletic-bilbao', position: 'ATA', age: 21, overall: 70, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'aritz-conde', name: 'Aritz Conde', clubId: 'athletic-bilbao', position: 'ATA', age: 21, overall: 68, nationality: 'Espanha', source: 'official-squad-2026-27' },

  // UEFA 2026/27 squads.
  { id: 'courtois', name: 'Thibaut Courtois', clubId: 'real-madrid', position: 'GOL', age: 34, overall: 90, nationality: 'Bélgica', source: 'official-squad-2026-27' },
  { id: 'militao', name: 'Éder Militão', clubId: 'real-madrid', position: 'ZAG', age: 28, overall: 89, nationality: 'Brasil', source: 'official-squad-2026-27' },
  { id: 'huijsen', name: 'Dean Huijsen', clubId: 'real-madrid', position: 'ZAG', age: 21, overall: 90, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'bellingham', name: 'Jude Bellingham', clubId: 'real-madrid', position: 'MEI', age: 23, overall: 90, nationality: 'Inglaterra', weeklySalaryBRL: 2524000, source: 'official-squad-2026-27' },
  { id: 'valverde', name: 'Federico Valverde', clubId: 'real-madrid', position: 'VOL', age: 28, overall: 94, nationality: 'Uruguai', source: 'official-squad-2026-27' },
  { id: 'tchouameni', name: 'Aurélien Tchouaméni', clubId: 'real-madrid', position: 'VOL', age: 26, overall: 91, nationality: 'França', source: 'official-squad-2026-27' },
  { id: 'mbappe', name: 'Kylian Mbappé', clubId: 'real-madrid', position: 'ATA', age: 27, overall: 91, nationality: 'França', weeklySalaryBRL: 3786000, source: 'official-squad-2026-27' },
  { id: 'vinicius', name: 'Vinícius Júnior', clubId: 'real-madrid', position: 'ATA', age: 26, overall: 89, nationality: 'Brasil', weeklySalaryBRL: 3786000, source: 'official-squad-2026-27' },
  { id: 'rodrygo', name: 'Rodrygo', clubId: 'real-madrid', position: 'ATA', age: 25, overall: 91, nationality: 'Brasil', source: 'official-squad-2026-27' },
  { id: 'joan-garcia', name: 'Joan García', clubId: 'barcelona', position: 'GOL', age: 25, overall: 87, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'kounde', name: 'Jules Koundé', clubId: 'barcelona', position: 'ZAG', age: 28, overall: 91, nationality: 'França', source: 'official-squad-2026-27' },
  { id: 'cubarsi', name: 'Pau Cubarsí', clubId: 'barcelona', position: 'ZAG', age: 19, overall: 90, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'pedri', name: 'Pedri', clubId: 'barcelona', position: 'MEI', age: 24, overall: 90, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'gavi', name: 'Gavi', clubId: 'barcelona', position: 'MEI', age: 22, overall: 90, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'lamine-yamal', name: 'Lamine Yamal', clubId: 'barcelona', position: 'ATA', age: 19, overall: 90, nationality: 'Espanha', weeklySalaryBRL: 2777000, source: 'official-squad-2026-27' },
  { id: 'raphinha', name: 'Raphinha', clubId: 'barcelona', position: 'ATA', age: 29, overall: 93, nationality: 'Brasil', source: 'official-squad-2026-27' },
  { id: 'chevalier', name: 'Lucas Chevalier', clubId: 'psg', position: 'GOL', age: 25, overall: 88, nationality: 'França', source: 'official-squad-2026-27' },
  { id: 'hakimi', name: 'Achraf Hakimi', clubId: 'psg', position: 'ZAG', age: 27, overall: 88, nationality: 'Marrocos', weeklySalaryBRL: 1651000, source: 'official-squad-2026-27' },
  { id: 'marquinhos', name: 'Marquinhos', clubId: 'psg', position: 'ZAG', age: 32, overall: 90, nationality: 'Brasil', source: 'official-squad-2026-27' },
  { id: 'pacho', name: 'Willian Pacho', clubId: 'psg', position: 'ZAG', age: 25, overall: 89, nationality: 'Equador', source: 'official-squad-2026-27' },
  { id: 'vitinha', name: 'Vitinha', clubId: 'psg', position: 'VOL', age: 26, overall: 90, nationality: 'Portugal', weeklySalaryBRL: 1651000, source: 'official-squad-2026-27' },
  { id: 'joao-neves', name: 'João Neves', clubId: 'psg', position: 'VOL', age: 21, overall: 88, nationality: 'Portugal', weeklySalaryBRL: 1541000, source: 'official-squad-2026-27' },
  { id: 'dembele', name: 'Ousmane Dembélé', clubId: 'psg', position: 'ATA', age: 29, overall: 90, nationality: 'França', weeklySalaryBRL: 2200000, source: 'official-squad-2026-27' },
  { id: 'kvaratskhelia', name: 'Khvicha Kvaratskhelia', clubId: 'psg', position: 'ATA', age: 25, overall: 93, nationality: 'Geórgia', weeklySalaryBRL: 1982000, source: 'official-squad-2026-27' },
  { id: 'neuer', name: 'Manuel Neuer', clubId: 'bayern-munique', position: 'GOL', age: 40, overall: 87, nationality: 'Alemanha', source: 'official-squad-2026-27' },
  { id: 'upamecano', name: 'Dayot Upamecano', clubId: 'bayern-munique', position: 'ZAG', age: 28, overall: 91, nationality: 'França', source: 'official-squad-2026-27' },
  { id: 'tah', name: 'Jonathan Tah', clubId: 'bayern-munique', position: 'ZAG', age: 30, overall: 89, nationality: 'Alemanha', source: 'official-squad-2026-27' },
  { id: 'kimmich', name: 'Joshua Kimmich', clubId: 'bayern-munique', position: 'VOL', age: 31, overall: 89, nationality: 'Alemanha', weeklySalaryBRL: 2423000, source: 'official-squad-2026-27' },
  { id: 'musiala', name: 'Jamal Musiala', clubId: 'bayern-munique', position: 'MEI', age: 23, overall: 89, nationality: 'Alemanha', weeklySalaryBRL: 2766000, source: 'official-squad-2026-27' },
  { id: 'olise', name: 'Michael Olise', clubId: 'bayern-munique', position: 'ATA', age: 24, overall: 90, nationality: 'França', source: 'official-squad-2026-27' },
  { id: 'kane', name: 'Harry Kane', clubId: 'bayern-munique', position: 'ATA', age: 33, overall: 90, nationality: 'Inglaterra', weeklySalaryBRL: 3430000, source: 'official-squad-2026-27' },
  { id: 'lautaro', name: 'Lautaro Martínez', clubId: 'inter-milao', position: 'ATA', age: 29, overall: 94, nationality: 'Argentina', weeklySalaryBRL: 2020000, source: 'official-squad-2026-27' },
  { id: 'thuran', name: 'Marcus Thuram', clubId: 'inter-milao', position: 'ATA', age: 29, overall: 91, nationality: 'França', source: 'official-squad-2026-27' },
  { id: 'bastoni', name: 'Alessandro Bastoni', clubId: 'inter-milao', position: 'ZAG', age: 27, overall: 92, nationality: 'Itália', source: 'official-squad-2026-27' },
  { id: 'barella', name: 'Nicolò Barella', clubId: 'inter-milao', position: 'VOL', age: 29, overall: 88, nationality: 'Itália', weeklySalaryBRL: 1459000, source: 'official-squad-2026-27' },
  { id: 'calhanoglu', name: 'Hakan Çalhanoğlu', clubId: 'inter-milao', position: 'VOL', age: 32, overall: 91, nationality: 'Turquia', source: 'official-squad-2026-27' },
  // Additional first-team names confirmed in the official 2026/27 Premier League squad lists.
  { id: 'eze', name: 'Eberechi Eze', clubId: 'arsenal', position: 'MEI', age: 28, overall: 86, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'hincapie', name: 'Piero Hincapié', clubId: 'arsenal', position: 'ZAG', age: 24, overall: 85, nationality: 'Equador', source: 'official-squad-2026-27' },
  { id: 'timber', name: 'Jurriën Timber', clubId: 'arsenal', position: 'ZAG', age: 25, overall: 86, nationality: 'Países Baixos', source: 'official-squad-2026-27' },
  { id: 'calafiori', name: 'Riccardo Calafiori', clubId: 'arsenal', position: 'ZAG', age: 24, overall: 85, nationality: 'Itália', source: 'official-squad-2026-27' },
  { id: 'havertz', name: 'Kai Havertz', clubId: 'arsenal', position: 'ATA', age: 27, overall: 86, nationality: 'Alemanha', source: 'official-squad-2026-27' },
  { id: 'white', name: 'Ben White', clubId: 'arsenal', position: 'ZAG', age: 29, overall: 84, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'elliot-anderson', name: 'Elliot Anderson', clubId: 'manchester-city', position: 'VOL', age: 24, overall: 85, nationality: 'Inglaterra', weeklySalaryBRL: 1850000, source: 'official-squad-2026-27' },
  { id: 'marc-guehi', name: 'Marc Guéhi', clubId: 'manchester-city', position: 'ZAG', age: 26, overall: 87, nationality: 'Inglaterra', weeklySalaryBRL: 2220000, source: 'official-squad-2026-27' },
  { id: 'ait-nouri', name: 'Rayan Aït-Nouri', clubId: 'manchester-city', position: 'ZAG', age: 25, overall: 84, nationality: 'Argélia', source: 'official-squad-2026-27' },
  { id: 'matheus-nunes', name: 'Matheus Nunes', clubId: 'manchester-city', position: 'VOL', age: 28, overall: 84, nationality: 'Portugal', source: 'official-squad-2026-27' },
  { id: 'dalot', name: 'Diogo Dalot', clubId: 'manchester-united', position: 'ZAG', age: 27, overall: 84, nationality: 'Portugal', source: 'official-squad-2026-27' },
  { id: 'mazraoui', name: 'Noussair Mazraoui', clubId: 'manchester-united', position: 'ZAG', age: 29, overall: 83, nationality: 'Marrocos', source: 'official-squad-2026-27' },
  { id: 'maguire', name: 'Harry Maguire', clubId: 'manchester-united', position: 'ZAG', age: 33, overall: 82, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'mount', name: 'Mason Mount', clubId: 'manchester-united', position: 'MEI', age: 27, overall: 83, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'rashford', name: 'Marcus Rashford', clubId: 'manchester-united', position: 'ATA', age: 29, overall: 85, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'zirkzee', name: 'Joshua Zirkzee', clubId: 'manchester-united', position: 'ATA', age: 25, overall: 82, nationality: 'Países Baixos', source: 'official-squad-2026-27' },
  { id: 'amad', name: 'Amad Diallo', clubId: 'manchester-united', position: 'ATA', age: 24, overall: 85, nationality: 'Costa do Marfim', source: 'official-squad-2026-27' },
  { id: 'mainoo', name: 'Kobbie Mainoo', clubId: 'manchester-united', position: 'VOL', age: 21, overall: 84, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'yoro', name: 'Leny Yoro', clubId: 'manchester-united', position: 'ZAG', age: 20, overall: 83, nationality: 'França', source: 'official-squad-2026-27' },
  { id: 'dorgu', name: 'Patrick Dorgu', clubId: 'manchester-united', position: 'ZAG', age: 22, overall: 81, nationality: 'Dinamarca', source: 'official-squad-2026-27' },
  { id: 'joelinton', name: 'Joelinton', clubId: 'newcastle', position: 'VOL', age: 30, overall: 85, nationality: 'Brasil', source: 'official-squad-2026-27' },
  { id: 'livramento', name: 'Tino Livramento', clubId: 'newcastle', position: 'ZAG', age: 24, overall: 84, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'hall', name: 'Lewis Hall', clubId: 'newcastle', position: 'ZAG', age: 22, overall: 83, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'mings', name: 'Tyrone Mings', clubId: 'aston-villa', position: 'ZAG', age: 33, overall: 81, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'mcginn', name: 'John McGinn', clubId: 'aston-villa', position: 'VOL', age: 32, overall: 84, nationality: 'Escócia', source: 'official-squad-2026-27' },
  { id: 'goretzka', name: 'Leon Goretzka', clubId: 'aston-villa', position: 'VOL', age: 31, overall: 85, nationality: 'Alemanha', source: 'official-squad-2026-27' },
  { id: 'tammy-abraham', name: 'Tammy Abraham', clubId: 'aston-villa', position: 'ATA', age: 29, overall: 83, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'joao-gomes', name: 'João Gomes', clubId: 'aston-villa', position: 'VOL', age: 25, overall: 84, nationality: 'Brasil', source: 'official-squad-2026-27' },


  // Additional first-team players from the official Premier League 2026/27 squad lists; non-FC ratings are scouting estimates.
  { id: 'mateo-kovacic', name: 'Mateo Kovačić', clubId: 'manchester-city', position: 'VOL', age: 32, overall: 83, nationality: 'Croácia', source: 'official-squad-2026-27' },
  { id: 'vitor-reis', name: 'Vitor Reis', clubId: 'manchester-city', position: 'ZAG', age: 20, overall: 78, nationality: 'Brasil', source: 'official-squad-2026-27' },
  { id: 'khusanov', name: 'Abdukodir Khusanov', clubId: 'manchester-city', position: 'ZAG', age: 22, overall: 81, nationality: 'Uzbequistão', source: 'official-squad-2026-27' },
  { id: 'rico-lewis', name: 'Rico Lewis', clubId: 'manchester-city', position: 'ZAG', age: 22, overall: 82, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'claudio-echeverri', name: 'Claudio Echeverri', clubId: 'manchester-city', position: 'MEI', age: 20, overall: 78, nationality: 'Argentina', source: 'official-squad-2026-27' },
  { id: 'nico-oreilly', name: 'Nico O’Reilly', clubId: 'manchester-city', position: 'VOL', age: 21, overall: 80, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'ronald-araujo', name: 'Ronald Araújo', clubId: 'liverpool', position: 'ZAG', age: 27, overall: 87, nationality: 'Uruguai', source: 'official-squad-2026-27' },
  { id: 'conor-bradley', name: 'Conor Bradley', clubId: 'liverpool', position: 'ZAG', age: 23, overall: 82, nationality: 'Irlanda do Norte', source: 'official-squad-2026-27' },
  { id: 'federico-chiesa', name: 'Federico Chiesa', clubId: 'liverpool', position: 'ATA', age: 29, overall: 83, nationality: 'Itália', source: 'official-squad-2026-27' },
  { id: 'hugo-ekitike', name: 'Hugo Ekitike', clubId: 'liverpool', position: 'ATA', age: 24, overall: 85, nationality: 'França', source: 'official-squad-2026-27' },
  { id: 'wataru-endo', name: 'Wataru Endo', clubId: 'liverpool', position: 'VOL', age: 33, overall: 81, nationality: 'Japão', source: 'official-squad-2026-27' },
  { id: 'jeremie-frimpong', name: 'Jeremie Frimpong', clubId: 'liverpool', position: 'ATA', age: 25, overall: 86, nationality: 'Países Baixos', source: 'official-squad-2026-27' },
  { id: 'gravenberch', name: 'Ryan Gravenberch', clubId: 'liverpool', position: 'VOL', age: 24, overall: 87, nationality: 'Países Baixos', source: 'official-squad-2026-27' },
  { id: 'kerkez', name: 'Milos Kerkez', clubId: 'liverpool', position: 'ZAG', age: 22, overall: 83, nationality: 'Hungria', source: 'official-squad-2026-27' },
  { id: 'mamardashvili', name: 'Giorgi Mamardashvili', clubId: 'liverpool', position: 'GOL', age: 26, overall: 85, nationality: 'Geórgia', source: 'official-squad-2026-27' },
  { id: 'fofana-chelsea', name: 'Wesley Fofana', clubId: 'chelsea', position: 'ZAG', age: 25, overall: 83, nationality: 'França', source: 'official-squad-2026-27' },
  { id: 'malo-gusto', name: 'Malo Gusto', clubId: 'chelsea', position: 'ZAG', age: 23, overall: 82, nationality: 'França', source: 'official-squad-2026-27' },
  { id: 'reece-james', name: 'Reece James', clubId: 'chelsea', position: 'ZAG', age: 27, overall: 85, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'romeo-lavia', name: 'Romeo Lavia', clubId: 'chelsea', position: 'VOL', age: 22, overall: 82, nationality: 'Bélgica', source: 'official-squad-2026-27' },
  { id: 'estevao', name: 'Estêvão', clubId: 'chelsea', position: 'ATA', age: 19, overall: 83, nationality: 'Brasil', source: 'official-squad-2026-27' },
  { id: 'bynoe-gittens', name: 'Jamie Bynoe-Gittens', clubId: 'chelsea', position: 'ATA', age: 22, overall: 82, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'emegha', name: 'Emmanuel Emegha', clubId: 'chelsea', position: 'ATA', age: 23, overall: 82, nationality: 'Países Baixos', source: 'official-squad-2026-27' },
  { id: 'bentancur', name: 'Rodrigo Bentancur', clubId: 'tottenham', position: 'VOL', age: 29, overall: 84, nationality: 'Uruguai', source: 'official-squad-2026-27' },
  { id: 'maddison', name: 'James Maddison', clubId: 'tottenham', position: 'MEI', age: 30, overall: 85, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'omar-marmoush', name: 'Omar Marmoush', clubId: 'tottenham', position: 'ATA', age: 27, overall: 86, nationality: 'Egito', source: 'official-squad-2026-27' },
  { id: 'savio', name: 'Sávio', clubId: 'tottenham', position: 'ATA', age: 22, overall: 84, nationality: 'Brasil', source: 'official-squad-2026-27' },
  { id: 'pedro-porro', name: 'Pedro Porro', clubId: 'tottenham', position: 'ZAG', age: 27, overall: 86, nationality: 'Espanha', source: 'official-squad-2026-27' },
  { id: 'robertson', name: 'Andrew Robertson', clubId: 'tottenham', position: 'ZAG', age: 32, overall: 84, nationality: 'Escócia', source: 'official-squad-2026-27' },
  { id: 'van-de-ven', name: 'Micky van de Ven', clubId: 'tottenham', position: 'ZAG', age: 25, overall: 86, nationality: 'Países Baixos', source: 'official-squad-2026-27' },
  { id: 'harvey-barnes', name: 'Harvey Barnes', clubId: 'newcastle', position: 'ATA', age: 28, overall: 85, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'dan-burn', name: 'Dan Burn', clubId: 'newcastle', position: 'ZAG', age: 34, overall: 80, nationality: 'Inglaterra', source: 'official-squad-2026-27' },
  { id: 'schar', name: 'Fabian Schär', clubId: 'newcastle', position: 'ZAG', age: 34, overall: 83, nationality: 'Suíça', source: 'official-squad-2026-27' },
  { id: 'yoane-wissa', name: 'Yoane Wissa', clubId: 'newcastle', position: 'ATA', age: 30, overall: 84, nationality: 'RD Congo', source: 'official-squad-2026-27' },
  { id: 'will-osula', name: 'William Osula', clubId: 'newcastle', position: 'ATA', age: 23, overall: 78, nationality: 'Dinamarca', source: 'official-squad-2026-27' },
  { id: 'zion-suzuki', name: 'Zion Suzuki', clubId: 'aston-villa', position: 'GOL', age: 24, overall: 82, nationality: 'Japão', source: 'official-squad-2026-27' },
  { id: 'matty-cash', name: 'Matty Cash', clubId: 'aston-villa', position: 'ZAG', age: 29, overall: 83, nationality: 'Polônia', source: 'official-squad-2026-27' },
  { id: 'lindelof', name: 'Victor Lindelöf', clubId: 'aston-villa', position: 'ZAG', age: 32, overall: 81, nationality: 'Suécia', source: 'official-squad-2026-27' },
  { id: 'ross-barkley', name: 'Ross Barkley', clubId: 'aston-villa', position: 'VOL', age: 33, overall: 80, nationality: 'Inglaterra', source: 'official-squad-2026-27' },

  // Key players from official CBF 2026 club/registration lists. Their OVRs are internal scouting estimates, not EA ratings.
  { id: 'kevin-viveros', name: 'Kevin Viveros', clubId: 'athletico-pr', position: 'ATA', age: 26, overall: 79, nationality: 'Colômbia', source: 'cbf-2026' },
  { id: 'joao-cruz-athletico', name: 'João Cruz', clubId: 'athletico-pr', position: 'MEI', age: 20, overall: 71, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'jadson-athletico', name: 'Jadson', clubId: 'athletico-pr', position: 'VOL', age: 32, overall: 74, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'ademir-bahia', name: 'Ademir', clubId: 'bahia', position: 'ATA', age: 31, overall: 78, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'luciano-juba', name: 'Luciano Juba', clubId: 'bahia', position: 'MEI', age: 27, overall: 80, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'willian-jose-bahia', name: 'Willian José', clubId: 'bahia', position: 'ATA', age: 34, overall: 78, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'erick-pulga', name: 'Erick Pulga', clubId: 'bahia', position: 'ATA', age: 26, overall: 78, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'bolasie-chape', name: 'Yannick Bolasie', clubId: 'chapecoense', position: 'ATA', age: 37, overall: 75, nationality: 'RD Congo', source: 'cbf-2026' },
  { id: 'bruno-pacheco', name: 'Bruno Pacheco', clubId: 'chapecoense', position: 'ZAG', age: 35, overall: 75, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'camilo-chape', name: 'Camilo', clubId: 'chapecoense', position: 'MEI', age: 39, overall: 73, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'yago-felipe', name: 'Yago Felipe', clubId: 'chapecoense', position: 'VOL', age: 31, overall: 75, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'kaio-jorge', name: 'Kaio Jorge', clubId: 'cruzeiro', position: 'ATA', age: 24, overall: 83, nationality: 'Brasil', weeklySalaryBRL: 450000, source: 'cbf-2026' },
  { id: 'lucas-silva-cruzeiro', name: 'Lucas Silva', clubId: 'cruzeiro', position: 'VOL', age: 33, overall: 76, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'fabricio-bruno', name: 'Fabrício Bruno', clubId: 'cruzeiro', position: 'ZAG', age: 30, overall: 81, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'wallisson-mirassol', name: 'Wallisson', clubId: 'mirassol', position: 'VOL', age: 28, overall: 73, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'shaylon', name: 'Shaylon', clubId: 'mirassol', position: 'MEI', age: 29, overall: 75, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'ze-roberto-mirassol', name: 'Zé Roberto', clubId: 'mirassol', position: 'ATA', age: 32, overall: 75, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'reinaldo-mirassol', name: 'Reinaldo', clubId: 'mirassol', position: 'ZAG', age: 37, overall: 74, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'alex-muralha', name: 'Alex Muralha', clubId: 'mirassol', position: 'GOL', age: 37, overall: 74, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'cleiton-braga', name: 'Cleiton', clubId: 'red-bull-bragantino', position: 'GOL', age: 29, overall: 78, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'tiago-volpi-braga', name: 'Tiago Volpi', clubId: 'red-bull-bragantino', position: 'GOL', age: 35, overall: 76, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'guzman-rodriguez', name: 'Guzmán Rodríguez', clubId: 'red-bull-bragantino', position: 'ZAG', age: 26, overall: 77, nationality: 'Uruguai', source: 'cbf-2026' },
  { id: 'alix-vinicius', name: 'Alix Vinicius', clubId: 'red-bull-bragantino', position: 'ZAG', age: 26, overall: 77, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'ignacio-sosa', name: 'Ignacio Sosa', clubId: 'red-bull-bragantino', position: 'VOL', age: 23, overall: 76, nationality: 'Uruguai', source: 'cbf-2026' },
  { id: 'eduardo-sasha', name: 'Eduardo Sasha', clubId: 'red-bull-bragantino', position: 'ATA', age: 34, overall: 78, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'isidro-pitta', name: 'Isidro Pitta', clubId: 'red-bull-bragantino', position: 'ATA', age: 27, overall: 80, nationality: 'Paraguai', source: 'cbf-2026' },
  { id: 'henry-mosquera', name: 'Henry Mosquera', clubId: 'red-bull-bragantino', position: 'ATA', age: 25, overall: 78, nationality: 'Colômbia', source: 'cbf-2026' },
  { id: 'caca-vitoria', name: 'Cacá', clubId: 'vitoria', position: 'ZAG', age: 26, overall: 76, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'nacho-laquintana', name: 'Nacho Laquintana', clubId: 'vitoria', position: 'ATA', age: 27, overall: 76, nationality: 'Uruguai', source: 'cbf-2026' },
  { id: 'osvaldo-vitoria', name: 'Osvaldo', clubId: 'vitoria', position: 'ATA', age: 39, overall: 72, nationality: 'Brasil', source: 'cbf-2026' },

  // Brazilian 2026 league players from club/CBF lists and public salary reporting.
  { id: 'jorginho-flamengo', name: 'Jorginho', clubId: 'flamengo', position: 'VOL', age: 34, overall: 84, nationality: 'Itália', weeklySalaryBRL: 747840, source: 'cbf-2026' },
  { id: 'memphis-corinthians', name: 'Memphis Depay', clubId: 'corinthians', position: 'ATA', age: 32, overall: 85, nationality: 'Países Baixos', weeklySalaryBRL: 849110, source: 'cbf-2026' },
  { id: 'rossi', name: 'Agustín Rossi', clubId: 'flamengo', position: 'GOL', age: 31, overall: 88, nationality: 'Argentina', source: 'cbf-2026' },
  { id: 'leo-pereira', name: 'Léo Pereira', clubId: 'flamengo', position: 'ZAG', age: 30, overall: 87, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'leo-ortiz', name: 'Léo Ortiz', clubId: 'flamengo', position: 'ZAG', age: 30, overall: 87, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'pulgar', name: 'Erick Pulgar', clubId: 'flamengo', position: 'VOL', age: 32, overall: 87, nationality: 'Chile', source: 'cbf-2026' },
  { id: 'arrascaeta', name: 'Giorgian De Arrascaeta', clubId: 'flamengo', position: 'MEI', age: 32, overall: 92, nationality: 'Uruguai', weeklySalaryBRL: 521930, source: 'cbf-2026' },
  { id: 'pedro-flamengo', name: 'Pedro', clubId: 'flamengo', position: 'ATA', age: 29, overall: 90, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'samuel-lino', name: 'Samuel Lino', clubId: 'flamengo', position: 'ATA', age: 26, overall: 88, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'carlos-miguel', name: 'Carlos Miguel', clubId: 'palmeiras', position: 'GOL', age: 28, overall: 84, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'gustavo-gomez', name: 'Gustavo Gómez', clubId: 'palmeiras', position: 'ZAG', age: 33, overall: 89, nationality: 'Paraguai', source: 'cbf-2026' },
  { id: 'murilo', name: 'Murilo', clubId: 'palmeiras', position: 'ZAG', age: 29, overall: 86, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'andreas-pereira', name: 'Andreas Pereira', clubId: 'palmeiras', position: 'MEI', age: 30, overall: 90, nationality: 'Brasil', weeklySalaryBRL: 693310, source: 'cbf-2026' },
  { id: 'marlon-freitas', name: 'Marlon Freitas', clubId: 'palmeiras', position: 'VOL', age: 31, overall: 85, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'vitor-roque', name: 'Vitor Roque', clubId: 'palmeiras', position: 'ATA', age: 21, overall: 91, nationality: 'Brasil', weeklySalaryBRL: 490770, source: 'cbf-2026' },
  { id: 'jhon-arias', name: 'Jhon Arias', clubId: 'palmeiras', position: 'ATA', age: 28, overall: 89, nationality: 'Colômbia', weeklySalaryBRL: 646570, source: 'cbf-2026' },
  // Brasileirão Série A salary anchors (SalarySport 2026 estimates, gross weekly BRL).
  { id: 'neymar-santos', name: 'Neymar Jr.', clubId: 'santos', position: 'ATA', age: 34, overall: 87, nationality: 'Brasil', weeklySalaryBRL: 1067230, source: 'cbf-2026' },
  { id: 'matheus-pereira-cruzeiro', name: 'Matheus Pereira', clubId: 'cruzeiro', position: 'MEI', age: 30, overall: 84, nationality: 'Brasil', weeklySalaryBRL: 771210, source: 'cbf-2026' },
  { id: 'gerson-cruzeiro', name: 'Gerson', clubId: 'cruzeiro', position: 'VOL', age: 29, overall: 84, nationality: 'Brasil', weeklySalaryBRL: 732260, source: 'cbf-2026' },
  { id: 'braithwaite-gremio', name: 'Martin Braithwaite', clubId: 'gremio', position: 'ATA', age: 35, overall: 81, nationality: 'Dinamarca', weeklySalaryBRL: 693310, source: 'cbf-2026' },
  { id: 'hulk-fluminense', name: 'Hulk', clubId: 'fluminense', position: 'ATA', age: 40, overall: 82, nationality: 'Brasil', weeklySalaryBRL: 521930, source: 'cbf-2026' },
  { id: 'gabigol-santos', name: 'Gabriel Barbosa', clubId: 'santos', position: 'ATA', age: 30, overall: 83, nationality: 'Brasil', weeklySalaryBRL: 630990, source: 'cbf-2026' },
  { id: 'wesley-cruzeiro', name: 'Wesley', clubId: 'cruzeiro', position: 'ATA', age: 27, overall: 82, nationality: 'Brasil', weeklySalaryBRL: 615410, source: 'cbf-2026' },
  { id: 'lucas-paqueta-flamengo', name: 'Lucas Paquetá', clubId: 'flamengo', position: 'MEI', age: 29, overall: 86, nationality: 'Brasil', weeklySalaryBRL: 514140, source: 'cbf-2026' },
  { id: 'sinisterra-cruzeiro', name: 'Luis Sinisterra', clubId: 'cruzeiro', position: 'ATA', age: 27, overall: 80, nationality: 'Colômbia', weeklySalaryBRL: 514140, source: 'cbf-2026' },
  { id: 'paulinho-palmeiras', name: 'Paulinho', clubId: 'palmeiras', position: 'ATA', age: 26, overall: 85, nationality: 'Brasil', weeklySalaryBRL: 506350, source: 'cbf-2026' },
  { id: 'alex-sandro-flamengo', name: 'Alex Sandro', clubId: 'flamengo', position: 'ZAG', age: 35, overall: 82, nationality: 'Brasil', weeklySalaryBRL: 490770, source: 'cbf-2026' },

  { id: 'de-bruyne-napoli', name: 'Kevin De Bruyne', clubId: 'napoli', position: 'MEI', age: 35, overall: 88, nationality: 'Bélgica', weeklySalaryBRL: 1346000, source: 'official-squad-2026-27' },

  // Confirmed top scorers from the 2026 CBF Série B/C tables; the rest of these squads is fictional depth.
  { id: 'mikael-crb', name: 'Mikael', clubId: 'crb', position: 'ATA', age: 26, overall: 77, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'robson-novorizontino', name: 'Robson', clubId: 'novorizontino', position: 'ATA', age: 29, overall: 76, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'romulo-novorizontino', name: 'Rômulo', clubId: 'novorizontino', position: 'MEI', age: 25, overall: 75, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'gustavo-coutinho', name: 'Gustavo Coutinho', clubId: 'atletico-go', position: 'ATA', age: 27, overall: 76, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'gabriel-operario', name: 'Gabriel', clubId: 'operario-pr', position: 'ATA', age: 27, overall: 74, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'hygor-botafogo-sp', name: 'Hygor', clubId: 'botafogo-sp', position: 'ATA', age: 34, overall: 74, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'italo-paysandu', name: 'Ítalo Carvalho', clubId: 'paysandu', position: 'ATA', age: 29, overall: 76, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'schiappacasse', name: 'Nicolás Schiappacasse', clubId: 'paysandu', position: 'ATA', age: 27, overall: 74, nationality: 'Uruguai', source: 'cbf-2026' },
  { id: 'ronald-maringa', name: 'Ronald Camarão', clubId: 'maringa', position: 'ATA', age: 22, overall: 75, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'getulio-inter-limeira', name: 'Getúlio', clubId: 'inter-limeira', position: 'ATA', age: 29, overall: 73, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'vitor-barreto', name: 'Vitor Barreto', clubId: 'ferroviaria', position: 'ATA', age: 24, overall: 74, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'maranhao-ferroviaria', name: 'Maranhão', clubId: 'ferroviaria', position: 'ATA', age: 31, overall: 72, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'galego-figueirense', name: 'Galego', clubId: 'figueirense', position: 'ATA', age: 27, overall: 73, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'salatiel-caxias', name: 'Salatiel', clubId: 'caxias', position: 'ATA', age: 34, overall: 74, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'adrianinho-brusque', name: 'Adrianinho', clubId: 'brusque', position: 'MEI', age: 26, overall: 73, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'marlyson-brusque', name: 'Marlyson', clubId: 'brusque', position: 'ATA', age: 28, overall: 73, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'matheus-lagoa-anapolis', name: 'Matheus Lagoa', clubId: 'anapolis', position: 'ATA', age: 25, overall: 70, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'fernandinho-anapolis', name: 'Fernandinho', clubId: 'anapolis', position: 'MEI', age: 30, overall: 69, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'tete-barra', name: 'Tete', clubId: 'barra-sc', position: 'ATA', age: 24, overall: 70, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'maikon-aquino-confianca', name: 'Maikon Aquino', clubId: 'confianca', position: 'ATA', age: 28, overall: 69, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'garrati-floresta', name: 'Garrati', clubId: 'floresta', position: 'ATA', age: 24, overall: 68, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'herbert-guarani', name: 'Herbert', clubId: 'guarani', position: 'ATA', age: 26, overall: 72, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'joao-paulo-guarani', name: 'João Paulo', clubId: 'guarani', position: 'MEI', age: 27, overall: 70, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'andre-maranhao', name: 'André', clubId: 'maranhao', position: 'ATA', age: 25, overall: 68, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'ygor-catatau-volta-redonda', name: 'Ygor Catatau', clubId: 'volta-redonda', position: 'ATA', age: 29, overall: 72, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'renan-gorni-ypiranga', name: 'Renan Gorni', clubId: 'ypiranga-rs', position: 'MEI', age: 26, overall: 69, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'nene-botafogo-pb', name: 'Nene', clubId: 'botafogo-pb', position: 'MEI', age: 44, overall: 70, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'chrystian-sport', name: 'Chrystian Barletta', clubId: 'sport', position: 'ATA', age: 25, overall: 77, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'perotti-sport', name: 'Pedro Perotti', clubId: 'sport', position: 'ATA', age: 28, overall: 76, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'bruno-santos-londrina', name: 'Bruno Santos', clubId: 'londrina', position: 'ATA', age: 27, overall: 75, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'boschiilia-operario', name: 'Gabriel Boschilia', clubId: 'operario-pr', position: 'MEI', age: 30, overall: 75, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'ronaldo-athletic', name: 'Ronaldo Tavares', clubId: 'athletic', position: 'ATA', age: 28, overall: 74, nationality: 'Portugal', source: 'cbf-2026' },
  { id: 'rai-juventude', name: 'Raí', clubId: 'juventude', position: 'ATA', age: 26, overall: 75, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'anselmo-ramon-goias', name: 'Anselmo Ramon', clubId: 'goias', position: 'ATA', age: 37, overall: 74, nationality: 'Brasil', source: 'cbf-2026' },
  { id: 'mauricio-morelli-botafogo-sp', name: 'Everton Morelli', clubId: 'botafogo-sp', position: 'VOL', age: 28, overall: 74, nationality: 'Brasil', source: 'cbf-2026' },
];

// Rebuild the Premier League roster from the official 2026/27 club squad pages.
// Keep established IDs, ages, internal Overall estimates and nationality for existing
// Copero records; new entries receive neutral age/rating defaults until individually
// calibrated. Names and broad positions are the official roster data.
const PREMIER_LEAGUE_CLUB_IDS = new Set(CLUBS.filter((club) => club.leagueId === 'PREMIER_LEAGUE').map((club) => club.id));
const legacyPremierLeaguePlayers = legacyPlayers.filter((player) => PREMIER_LEAGUE_CLUB_IDS.has(player.clubId));
const legacyPremierLeagueByName = new Map(legacyPremierLeaguePlayers.map((player) => [
  player.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(),
  player,
]));
function playerSlug(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
function stableRosterVariation(value: string): number {
  return (hashString(value) % 5) - 2;
}
const premierLeaguePlayers: WorldPlayer[] = PREMIER_LEAGUE_SQUAD_2026_27.map((entry) => {
  const normalizedName = entry.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const previous = legacyPremierLeagueByName.get(normalizedName);
  const club = getClubById(entry.clubId);
  const clubLevel = Math.round((club.prestige + club.attack + club.defense) / 3);
  const id = previous?.id ?? `pl-${entry.clubId}-${playerSlug(entry.name)}`;
  return {
    id,
    name: entry.name,
    clubId: entry.clubId,
    position: entry.position,
    age: previous?.age ?? 24,
    overall: previous?.overall ?? Math.max(55, Math.min(86, clubLevel - 3 + stableRosterVariation(id))),
    nationality: previous?.nationality ?? entry.nationality ?? '',
    weeklySalaryBRL: previous?.weeklySalaryBRL,
    salarySource: previous?.salarySource,
    source: 'official-squad-2026-27',
  };
});
const realPlayers: WorldPlayer[] = [
  ...legacyPlayers.filter((player) => !PREMIER_LEAGUE_CLUB_IDS.has(player.clubId)),
  ...premierLeaguePlayers,
];

// Player attributes are generated locally from the player's position, age and squad level.
for (const player of realPlayers) {
  if (player.weeklySalaryBRL) {
    player.salarySource = player.source === 'cbf-2026' ? 'SalarySport estimate' : 'Capology estimate';
  }
}

export const REAL_WORLD_PLAYERS_2026_27: readonly WorldPlayer[] = realPlayers;

const firstNames = ['Lucas', 'Matheus', 'João', 'Gabriel', 'Pedro', 'Rafael', 'Caio', 'Enzo', 'Guilherme', 'Bruno', 'Miguel', 'Arthur', 'Davi', 'Nicolas', 'Samuel', 'Thiago'];
const surnames = ['Silva', 'Costa', 'Oliveira', 'Santos', 'Ferreira', 'Almeida', 'Ribeiro', 'Carvalho', 'Martins', 'Lima', 'Mendes', 'Barbosa', 'Rocha', 'Pereira', 'Gomes', 'Azevedo'];
const positions: Position[] = ['GOL', 'ZAG', 'VOL', 'MEI', 'ATA'];
const positionBonus: Record<Position, number> = { GOL: 0, ZAG: 0, VOL: 0, MEI: 1, ATA: 1 };

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return hash >>> 0;
}

function generatedSquadMembers(club: Club, existingPlayers: readonly WorldPlayer[] = []): WorldPlayer[] {
  // Premier League squads are fully populated from the official 2026/27 roster list.
  // Never append synthetic names to these clubs (e.g. random 'Guilherme Ferreira').
  if (club.leagueId === 'PREMIER_LEAGUE') return [];
  // Reserve players should provide realistic squad depth without out-rating the
  // club's established starters just because the club has high prestige.
  const baseLevel = Math.round((club.prestige + club.attack + club.defense) / 3) - 6;
  return positions.flatMap((position) => {
    const existing = existingPlayers.filter((player) => player.position === position).length;
    const count = Math.max(0, 5 - existing);
    return Array.from({ length: count }, (_, index) => {
      const seed = hashString(`${club.id}:${position}:${index}`);
      const first = firstNames[seed % firstNames.length];
      const last = surnames[Math.floor(seed / 19) % surnames.length];
      const level = Math.min(91, Math.max(42, baseLevel + positionBonus[position] - index * 3 - (club.division - 1) * 5));
      return {
        id: `academy-${club.id}-${position}-${index}`,
        name: `${first} ${last}`,
        clubId: club.id,
        position,
        age: 18 + (seed % 12),
        overall: level,
        nationality: club.country,
        source: 'generated-reserve' as const,
      };
    });
  });
}

function playerCurrentClub(player: WorldPlayer, transfers: readonly WorldTransferRecord[]): string {
  return transfers
    .filter((record) => record.playerId === player.id)
    .sort((a, b) => b.season - a.season)[0]?.toClubId ?? player.clubId;
}

export function getCurrentSquadPlayers(
  clubId: string,
  transfers: readonly WorldTransferRecord[] = [],
  development: Record<string, WorldPlayerDevelopment> = {}
): WorldPlayer[] {
  const club = getClubById(clubId);
  const moved = realPlayers
    .filter((player) => playerCurrentClub(player, transfers) === clubId)
    .map((player) => {
      const evolved = development[player.id];
      return {
        ...player,
        clubId,
        age: evolved?.age ?? player.age,
        overall: evolved?.overall ?? player.overall,
        playerAttributes: evolved?.playerAttributes ?? player.playerAttributes,
      };
    });
  const generated = generatedSquadMembers(club, moved);
  return [...moved, ...generated].map((player) => ({
    ...player,
    playerAttributes: normalizePlayerAttributes(
      development[player.id]?.playerAttributes ?? player.playerAttributes
    ) ?? generatePlayerAttributes(player),
  }));
}

export function getSquadPositionBenchmark(
  club: Club,
  position: Position,
  transfers: readonly WorldTransferRecord[] = [],
  development: Record<string, WorldPlayerDevelopment> = {}
): number {
  const topPlayers = getCurrentSquadPlayers(club.id, transfers, development)
    .filter((player) => player.position === position)
    .sort((a, b) => b.overall - a.overall)
    .slice(0, 2);
  if (!topPlayers.length) return Math.round((club.prestige + club.attack + club.defense) / 3);
  if (topPlayers.length === 1) return topPlayers[0].overall;
  return Math.round(topPlayers[0].overall * 0.58 + topPlayers[1].overall * 0.42);
}

export function getSquadRoleProjection(
  clubId: string,
  position: Position,
  playerLevel: number,
  transfers: readonly WorldTransferRecord[] = [],
  development: Record<string, WorldPlayerDevelopment> = {}
): 'ESTRELA' | 'TITULAR' | 'ROTAÇÃO' | 'POUCAS_CHANCES' {
  const benchmark = getSquadPositionBenchmark(getClubById(clubId), position, transfers, development);
  const gap = playerLevel - benchmark;
  if (gap >= 12) return 'ESTRELA';
  if (gap >= -3) return 'TITULAR';
  if (gap >= -13) return 'ROTAÇÃO';
  return 'POUCAS_CHANCES';
}

/** Simulates gradual player development at the end of each season. */
export function simulateWorldPlayerOffseason(
  previous: Record<string, WorldPlayerDevelopment> = {},
  nextSeason: number
): Record<string, WorldPlayerDevelopment> {
  const next = { ...previous };
  const outfieldFocus: Record<Exclude<Position, 'GOL'>, Array<keyof Omit<OutfieldPlayerAttributes, 'kind'>>> = {
    ATA: ['attacking', 'technical', 'stamina'],
    MEI: ['creativity', 'technical', 'stamina'],
    VOL: ['defending', 'tactical', 'stamina'],
    ZAG: ['defending', 'tactical', 'stamina'],
  };
  const goalkeeperFocus: Array<keyof Omit<GoalkeeperPlayerAttributes, 'kind'>> = [
    'saves', 'anticipation', 'tactical', 'ballDistribution', 'aerial', 'stamina',
  ];

  for (const player of realPlayers) {
    const current = previous[player.id] ?? {
      age: player.age,
      overall: player.overall,
      lastUpdatedSeason: Math.max(0, nextSeason - 1),
    };
    if (current.lastUpdatedSeason >= nextSeason) continue;

    // Stable per-player/per-season form: repeat calculations never re-roll a save.
    const formRoll = (hashString(`${player.id}:season-form:${nextSeason}`) % 1000) / 1000;
    const elapsedSeasons = Math.max(1, nextSeason - current.lastUpdatedSeason);
    const age = current.age + elapsedSeasons;
    const growthRate = age <= 21 ? 0.62 : age <= 25 ? 0.43 : age <= 29 ? 0.24 : 0.08;
    const playerAttributes: PlayerAttributeValues = normalizePlayerAttributes(current.playerAttributes)
      ?? generatePlayerAttributes({ ...player, age: current.age, overall: current.overall });
    const baseAttributes: PlayerAttributeValues = normalizePlayerAttributes(current.basePlayerAttributes)
      ?? { ...playerAttributes };

    if (playerAttributes.kind === 'OUTFIELD') {
      const focus = player.position === 'GOL' ? [] : outfieldFocus[player.position];
      if (formRoll < growthRate && focus.length) {
        const first = focus[hashString(`${player.id}:${nextSeason}:focus`) % focus.length];
        playerAttributes[first] = Math.min(100, playerAttributes[first] + 1);
        if (age <= 23 && formRoll < growthRate * 0.28) {
          const second = focus[(focus.indexOf(first) + 1) % focus.length];
          playerAttributes[second] = Math.min(100, playerAttributes[second] + 1);
        }
      }
      if (age >= 31 && formRoll > 0.78) {
        const declineKeys: Array<keyof Omit<OutfieldPlayerAttributes, 'kind'>> = player.position === 'ATA'
          ? ['attacking', 'technical']
          : ['technical', 'tactical'];
        const key = declineKeys[hashString(`${player.id}:${nextSeason}:decline`) % declineKeys.length];
        playerAttributes[key] = Math.max(1, playerAttributes[key] - 1);
      }
    } else if (playerAttributes?.kind === 'GOALKEEPER') {
      if (formRoll < growthRate) {
        const key = goalkeeperFocus[hashString(`${player.id}:${nextSeason}:gk-focus`) % goalkeeperFocus.length];
        playerAttributes[key] = Math.min(100, playerAttributes[key] + 1);
      } else if (age >= 33 && formRoll > 0.76) {
        const key: keyof Omit<GoalkeeperPlayerAttributes, 'kind'> = 'saves';
        playerAttributes[key] = Math.max(1, playerAttributes[key] - 1);
      }
    }

    let overall = current.overall;
    if (age <= 21 && formRoll < 0.38) overall += 1;
    else if (age >= 32 && formRoll > 0.72) overall -= 1;
    else if (age >= 27 && age <= 31 && formRoll < 0.12) overall += 1;

    next[player.id] = {
      ...current,
      age,
      overall: Math.max(40, Math.min(99, overall)),
      playerAttributes,
      basePlayerAttributes: baseAttributes,
      lastUpdatedSeason: nextSeason,
    };
  }

  return next;
}

/** Public wage reference medians, gross per week and converted to BRL where needed.
 * Based on public 2026/27 estimates from Capology and SalarySport; lower Brazilian tiers
 * are derived conservatively from the Série A reference. These are calibration estimates,
 * not official individual contract disclosures.
 */
export const REAL_WORLD_WAGE_REFERENCES = {
  BRASILEIRAO_A: { medianWeeklyBRL: 56867, source: 'SalarySport · Brasileirão Série A 2026' },
  PREMIER_LEAGUE: { medianWeeklyBRL: 500000, source: 'Capology/SalarySport · Premier League 2026/27 estimates, converted to BRL' },
  SERIE_A: { medianWeeklyBRL: 218120, source: 'Capology/SalarySport · Serie A 2026/27 estimates, converted to BRL' },
  LIGUE_1: { medianWeeklyBRL: 98420, source: 'Capology/SalarySport · Ligue 1 2026/27 estimates, converted to BRL' },
  LALIGA: { medianWeeklyBRL: 176000, source: 'Capology/SalarySport · La Liga 2026/27 estimates, converted to BRL' },
  BUNDESLIGA: { medianWeeklyBRL: 180000, source: 'Capology/SalarySport · Bundesliga 2026/27 estimates, converted to BRL' },
} as const;

// Relative wage weights are anchored to SalarySport's 2026 Brasileirão
// position averages: keepers/defenders below the league average, attackers above.
const POSITION_WAGE_FACTOR: Record<Position, number> = {
  GOL: 0.62, ZAG: 0.82, VOL: 0.88, MEI: 0.90, ATA: 1.30,
};

function ageWageFactor(age: number): number {
  if (age <= 19) return 0.30;
  if (age <= 22) return 0.42;
  if (age <= 25) return 0.70;
  if (age <= 28) return 0.92;
  if (age <= 31) return 1.05;
  if (age <= 34) return 1.12;
  return 0.94;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function roleSalaryFactor(role: ReturnType<typeof getSquadRoleProjection>): number {
  if (role === 'ESTRELA') return 1.34;
  if (role === 'TITULAR') return 1.12;
  if (role === 'ROTAÇÃO') return 0.72;
  if (role === 'POUCAS_CHANCES') return 0.58;
  return 0.58;
}

function clubPrestigeSalaryFactor(club: Club): number {
  return Math.max(0.86, Math.min(1.18, 0.80 + club.prestige * 0.0036));
}

function formSalaryFactor(averageRating: number): number {
  return Math.max(0.82, Math.min(1.17, 0.92 + (averageRating - 6.5) * 0.065));
}

function superstarSalaryFactor(level: number, club: Club): number {
  return 1 + Math.max(0, level - 88) * 0.055 * Math.max(0, Math.min(1, (club.prestige - 78) / 18));
}

interface LeagueWageCurve {
  baseAt75: number;
  growth: number;
}

const wageCurveCache = new Map<LeagueId, LeagueWageCurve>();

/**
 * Fits a robust logarithmic wage curve to real-player salary anchors within each league.
 * The anchor's actual projected squad role is used when normalizing, so a top earner
 * is not treated as a generic star merely because of OVR. Median pairwise slopes and
 * median intercepts limit the influence of unusual public wage estimates.
 */
function getLeagueWageCurve(leagueId: LeagueId): LeagueWageCurve {
  const cached = wageCurveCache.get(leagueId);
  if (cached) return cached;

  const reference = REAL_WORLD_WAGE_REFERENCES[leagueId].medianWeeklyBRL;
  const anchors = realPlayers
    .filter((player) => player.weeklySalaryBRL && player.overall >= 75 && getClubById(player.clubId).leagueId === leagueId)
    .map((player) => {
      const club = getClubById(player.clubId);
      const level = getSalaryAnchorLevel(player);
      const roleFactor = roleSalaryFactor(getSquadRoleProjection(player.clubId, player.position, player.overall));
      const normalization = ageWageFactor(player.age) * POSITION_WAGE_FACTOR[player.position] *
        clubPrestigeSalaryFactor(club) * roleFactor * formSalaryFactor(6.8) *
        (player.age <= 19 ? 0.94 : 1) * superstarSalaryFactor(level, club);
      return { level, normalizedLogWage: Math.log(Math.max(1, player.weeklySalaryBRL! / normalization)) };
    });

  if (anchors.length < 2) {
    const fallback = { baseAt75: reference, growth: FALLBACK_RATING_GROWTH[leagueId] };
    wageCurveCache.set(leagueId, fallback);
    return fallback;
  }

  const pairwiseSlopes: number[] = [];
  for (let left = 0; left < anchors.length; left += 1) {
    for (let right = left + 1; right < anchors.length; right += 1) {
      const deltaLevel = anchors[right].level - anchors[left].level;
      if (Math.abs(deltaLevel) < 2) continue;
      pairwiseSlopes.push((anchors[right].normalizedLogWage - anchors[left].normalizedLogWage) / deltaLevel);
    }
  }
  const observedGrowth = pairwiseSlopes.length ? Math.exp(median(pairwiseSlopes)) : FALLBACK_RATING_GROWTH[leagueId];
  const fallbackGrowth = FALLBACK_RATING_GROWTH[leagueId];
  // Individual public contracts are noisy (bonuses, image rights and different
  // reporting methods). Keep the observed slope near the league reference curve.
  const growth = Math.max(fallbackGrowth * 0.98, Math.min(fallbackGrowth * 1.06, observedGrowth));
  const normalizedAt75 = median(anchors.map((anchor) => anchor.normalizedLogWage - Math.log(growth) * (anchor.level - 75)));
  // Public anchors focus on prominent names; cap their extrapolated baseline so
  // a normal 75 OVR starter does not receive a superstar-level median salary.
  const baseAt75 = Math.max(reference * 0.70, Math.min(reference * 1.30, Math.exp(normalizedAt75)));
  const curve = { baseAt75, growth };
  wageCurveCache.set(leagueId, curve);
  return curve;
}

/** Position-weighted player attributes refine wage estimates. */
export function getSalaryAnchorLevel(player: WorldPlayer): number {
  const attributes = player.playerAttributes ?? generatePlayerAttributes(player);
  let attributeLevel: number;
  if (attributes.kind === 'GOALKEEPER') {
    attributeLevel = attributes.saves * 0.28 + attributes.anticipation * 0.24 +
      attributes.ballDistribution * 0.16 + attributes.aerial * 0.12 + attributes.tactical * 0.20;
  } else {
    const weights: Record<Exclude<Position, 'GOL'>, Record<keyof Omit<OutfieldPlayerAttributes, 'kind'>, number>> = {
      ATA: { attacking: 0.36, creativity: 0.20, defending: 0.03, technical: 0.27, tactical: 0.14, stamina: 0 },
      MEI: { attacking: 0.14, creativity: 0.30, defending: 0.10, technical: 0.26, tactical: 0.20, stamina: 0 },
      VOL: { attacking: 0.07, creativity: 0.20, defending: 0.28, technical: 0.18, tactical: 0.27, stamina: 0 },
      ZAG: { attacking: 0.03, creativity: 0.08, defending: 0.39, technical: 0.16, tactical: 0.34, stamina: 0 },
    };
    const profileWeights = player.position === 'GOL'
      ? weights.ZAG
      : weights[player.position];
    attributeLevel = (Object.entries(profileWeights) as Array<[keyof typeof profileWeights, number]>)
      .reduce((sum, [key, weight]) => sum + attributes[key] * weight, 0);
  }
  return Math.round(player.overall * 0.60 + attributeLevel * 0.40);
}

const FALLBACK_RATING_GROWTH: Record<LeagueId, number> = {
  BRASILEIRAO_A: 1.18,
  PREMIER_LEAGUE: 1.105,
  SERIE_A: 1.095,
  LIGUE_1: 1.12,
  LALIGA: 1.115,
  BUNDESLIGA: 1.12,
};

/** Derives the growth rate from verified public player-wage anchors. */
export function getLeagueRatingGrowthFactor(leagueId: LeagueId): number {
  return getLeagueWageCurve(leagueId).growth;
}

export function estimateWeeklySalaryBRL(input: {
  club: Club;
  playerLevel: number;
  role: TransferOffer['role'];
  averageRating: number;
  age?: number;
  position?: Position;
  isRenewal?: boolean;
}): number {
  const { club, playerLevel, role, averageRating, age = 24, position = 'MEI', isRenewal = false } = input;
  const divisionFactor = club.leagueId === 'BRASILEIRAO_A'
    ? ({ 1: 1, 2: 0.35, 3: 0.12 } as const)[club.division]
    : 1;
  const level = Math.max(45, Math.min(99, playerLevel));
  const curve = getLeagueWageCurve(club.leagueId);
  const ratingFactor = Math.pow(curve.growth, level - 75);
  const roleFactor = role === 'ESTRELA' ? 1.34 : role === 'TITULAR' ? 1.12 : role === 'ROTAÇÃO' ? 0.72 : role === 'POUCAS_CHANCES' ? 0.58 : 0.58;
  const youthDevelopmentFactor = age <= 19 ? 0.94 : 1;
  const renewalFactor = isRenewal ? 1.035 : 1;
  const raw = curve.baseAt75 * divisionFactor * ratingFactor * clubPrestigeSalaryFactor(club) * roleFactor *
    formSalaryFactor(averageRating) * ageWageFactor(age) * POSITION_WAGE_FACTOR[position] *
    youthDevelopmentFactor * superstarSalaryFactor(level, club) * renewalFactor;
  const minimum = club.leagueId === 'BRASILEIRAO_A' && club.division === 3 ? 1200 : 1800;
  return Math.max(minimum, Math.round(raw / 50) * 50);
}


function leagueTierScore(club: Club): number {
  const leagueBonus: Record<LeagueId, number> = {
    PREMIER_LEAGUE: 30,
    LALIGA: 28,
    BUNDESLIGA: 26,
    SERIE_A: 24,
    LIGUE_1: 22,
    BRASILEIRAO_A: ({ 1: 12, 2: 2, 3: -8 } as const)[club.division],
  };
  return club.prestige + leagueBonus[club.leagueId];
}

const TRANSFER_RIVALRIES: string[][] = [
  ['real-madrid', 'barcelona'],
  ['manchester-city', 'manchester-united'],
  ['liverpool', 'manchester-united'],
  ['arsenal', 'tottenham'],
  ['chelsea', 'arsenal'],
  ['arsenal', 'manchester-city'],
  ['bayern-munique', 'borussia-dortmund'],
  ['inter-milao', 'milan'],
  ['flamengo', 'fluminense'],
  ['flamengo', 'vasco'],
  ['flamengo', 'botafogo'],
  ['palmeiras', 'corinthians'],
  ['sao-paulo', 'corinthians'],
  ['atletico-mg', 'cruzeiro'],
  ['athletico-pr', 'coritiba'],
];

function areDirectRivals(firstClubId: string, secondClubId: string): boolean {
  return TRANSFER_RIVALRIES.some((rivalry) => rivalry.includes(firstClubId) && rivalry.includes(secondClubId));
}

function currentWorldPlayerSalary(
  player: WorldPlayer,
  club: Club,
  transfers: readonly WorldTransferRecord[],
  season: number
): number {
  const latest = transfers
    .filter((record) => record.playerId === player.id)
    .sort((a, b) => b.season - a.season)[0];
  if (latest?.weeklySalaryBRL) return latest.weeklySalaryBRL;
  const age = player.age + Math.max(0, season - 2027);
  const role = getSquadRoleProjection(club.id, player.position, player.overall, transfers);
  return estimateWeeklySalaryBRL({
    club,
    playerLevel: getSalaryAnchorLevel(player),
    role,
    averageRating: 6.8,
    age,
    position: player.position,
  });
}

/**
 * Simulates a restrained, plausible off-season window for the curated 2026/27 pool.
 * Moves are based on player age, role, positional surplus, league hierarchy and the
 * destination's realistic depth chart. It is a career-world simulation, not a claim
 * to predict actual future transfers.
 */
export function simulateWorldTransferWindow(
  previous: readonly WorldTransferRecord[],
  season: number,
  rng: () => number,
  development: Record<string, WorldPlayerDevelopment> = {}
): WorldTransferRecord[] {
  const newMoves: WorldTransferRecord[] = [];
  const destinationCounts = new Map<string, number>();
  const available = [...realPlayers];
  for (let index = available.length - 1; index > 0; index -= 1) {
    const targetIndex = Math.floor(rng() * (index + 1));
    [available[index], available[targetIndex]] = [available[targetIndex], available[index]];
  }

  for (const player of available) {
    if (newMoves.length >= 8) break;
    if (previous.some((record) => record.playerId === player.id && record.season >= season)) continue;
    const transfersSoFar = [...previous, ...newMoves];
    const fromClubId = playerCurrentClub(player, transfersSoFar);
    const fromClub = CLUBS.find((club) => club.id === fromClubId);
    if (!fromClub) continue;

    const evolved = development[player.id];
    const age = evolved?.age ?? (player.age + Math.max(0, season - 2027));
    const currentPlayer: WorldPlayer = {
      ...player,
      age,
      overall: evolved?.overall ?? player.overall,
      playerAttributes: evolved?.playerAttributes ?? player.playerAttributes,
    };
    if (age >= 39) continue;
    const fromBenchmark = getSquadPositionBenchmark(fromClub, player.position, transfersSoFar, development);
    const currentRoleGap = currentPlayer.overall - fromBenchmark;
    const ageMovement = age <= 21 ? 0.014 : age <= 24 ? 0.019 : age <= 29 ? 0.016 : age <= 32 ? 0.027 : age <= 35 ? 0.055 : 0.075;
    const roleNeed = currentRoleGap < -12 ? 0.075 : currentRoleGap < -7 ? 0.052 : currentRoleGap < -3 ? 0.026 : 0;
    const surplusMovement = currentRoleGap >= 10 ? 0.012 : 0;
    const establishedEliteStarter = fromClub.prestige >= 88 && currentPlayer.overall >= 88 && currentRoleGap >= -3 && age <= 31;
    const primeEliteStar = currentPlayer.overall >= 91 && age <= 29 && currentRoleGap >= -3;
    let movementChance = ageMovement + roleNeed + surplusMovement;
    if (establishedEliteStarter) movementChance *= 0.20;
    if (primeEliteStar) movementChance *= 0.45;
    movementChance = Math.max(0.004, Math.min(0.13, movementChance));
    if (rng() > movementChance) continue;

    const currentLevel = leagueTierScore(fromClub);
    const developmentJump = age <= 21 ? 13 : age <= 24 ? 10 : age <= 29 ? 7 : age <= 32 ? 5 : 2;
    const allowDrop = age >= 32 || currentRoleGap < -8;
    const destinations = CLUBS.filter((club) => {
      if (club.id === fromClubId || (destinationCounts.get(club.id) ?? 0) >= 2) return false;
      const targetLevel = leagueTierScore(club);
      const tierDelta = targetLevel - currentLevel;
      if (tierDelta > developmentJump) return false;
      if (!allowDrop && tierDelta < -10) return false;
      if (areDirectRivals(fromClubId, club.id)) return false;

      const fromBrazil = fromClub.leagueId === 'BRASILEIRAO_A';
      const toBrazil = club.leagueId === 'BRASILEIRAO_A';
      if (fromBrazil && !toBrazil && !(currentPlayer.overall >= 82 && age <= 28)) return false;
      if (!fromBrazil && toBrazil && !(currentPlayer.overall >= 82 && age >= 30 && club.division === 1)) return false;
      if (fromBrazil && toBrazil && Math.abs(club.division - fromClub.division) > (age >= 30 ? 2 : 1)) return false;

      const positionalCompetition = getSquadPositionBenchmark(club, player.position, transfersSoFar, development);
      const projectedGap = currentPlayer.overall - positionalCompetition;
      if (club.prestige >= 94 && currentPlayer.overall < 90) return false;
      if (club.prestige >= 90 && currentPlayer.overall < 85) return false;
      if (age <= 23 && projectedGap < -5) return false;
      if (projectedGap < -10) return false;
      if (establishedEliteStarter && club.prestige < fromClub.prestige - 4) return false;
      if (primeEliteStar && club.prestige < 86) return false;
      return true;
    });
    if (!destinations.length) continue;

    const target = destinations
      .map((club) => {
        const destinationLevel = leagueTierScore(club);
        const positionalNeed = getSquadPositionBenchmark(club, player.position, transfersSoFar, development);
        const projectedGap = currentPlayer.overall - positionalNeed;
        const roleFit = projectedGap >= 3 && projectedGap <= 10 ? 11
          : projectedGap >= -3 ? 8
            : projectedGap >= -7 ? 3 : -8;
        const leagueContinuity = club.leagueId === fromClub.leagueId ? 5 : 0;
        const countryContinuity = club.country === fromClub.country ? 3 : 0;
        const developmentFit = age <= 24 && projectedGap >= -2 && projectedGap <= 9 ? 5 : 0;
        const prestigeJumpPenalty = Math.max(0, destinationLevel - currentLevel - 3) * 1.15;
        const overqualifiedPenalty = Math.max(0, projectedGap - 15) * 0.8;
        const rivalryPenalty = areDirectRivals(fromClubId, club.id) ? 100 : 0;
        const fit = 42 - Math.abs(projectedGap - 3) * 1.05 - Math.abs(destinationLevel - currentLevel) * 0.32 +
          roleFit + leagueContinuity + countryContinuity + developmentFit - prestigeJumpPenalty - overqualifiedPenalty - rivalryPenalty;
        return { club, score: fit + rng() * 2.5 };
      })
      .sort((a, b) => b.score - a.score)[0]?.club;
    if (!target) continue;

    const targetRole = getSquadRoleProjection(target.id, player.position, currentPlayer.overall, transfersSoFar, development);
    const weeklySalaryEstimate = estimateWeeklySalaryBRL({
      club: target,
      playerLevel: getSalaryAnchorLevel(currentPlayer),
      role: targetRole,
      averageRating: 6.8,
      age,
      position: player.position,
    });
    const previousSalary = currentWorldPlayerSalary(player, fromClub, transfersSoFar, season);
    const salaryFloor = previousSalary * (target.prestige < fromClub.prestige - 8 ? 0.62 : 0.82);
    const salaryCeiling = previousSalary * (target.prestige > fromClub.prestige + 8 ? 1.55 : 1.28);
    const weeklySalaryBRL = Math.round(Math.max(salaryFloor, Math.min(salaryCeiling, weeklySalaryEstimate)) / 50) * 50;

    const pickText = (variants: string[]): string =>
      variants[Math.min(variants.length - 1, Math.floor(rng() * variants.length))];
    const motivationText = currentRoleGap < -3
      ? pickText([
          `${player.name} deixa o ${fromClub.name} depois de uma passagem marcada pela concorrência na sua posição. A mudança oferece a possibilidade de disputar minutos em um contexto diferente.`,
          `Com espaço limitado no ${fromClub.name}, ${player.name} aceitou a proposta do ${target.name} para buscar uma sequência maior de jogos.`,
          `A disputa interna no ${fromClub.name} pesou na decisão. ${player.name} encerra esse ciclo e tenta reconstruir sua participação no ${target.name}.`,
        ])
      : age <= 24
        ? pickText([
            `Aos ${age} anos, ${player.name} muda de ambiente para enfrentar uma nova etapa de desenvolvimento e ganhar experiência em outro elenco.`,
            `${player.name} encara a transferência como um passo de crescimento: aos ${age} anos, terá um novo contexto para disputar espaço e amadurecer.`,
            `O movimento leva ${player.name} a um projeto diferente em uma fase importante da carreira, com a expectativa de ampliar sua experiência competitiva.`,
          ])
        : age >= 32
          ? pickText([
              `${player.name} inicia uma nova etapa levando experiência para o elenco do ${target.name}.`,
              `Aos ${age} anos, ${player.name} troca de cenário e chega ao ${target.name} para acrescentar experiência à posição.`,
              `O ${target.name} aposta na experiência de ${player.name} para reforçar as alternativas do elenco nesta fase da carreira.`,
            ])
          : currentRoleGap >= 10
            ? pickText([
                `Depois de conquistar espaço no ${fromClub.name}, ${player.name} aceitou um novo desafio e terá de provar seu valor em outro ambiente.`,
                `${player.name} encerra uma etapa produtiva no ${fromClub.name} e parte para uma nova disputa por espaço no ${target.name}.`,
                `A transferência abre um novo capítulo para ${player.name}, que deixa o ${fromClub.name} depois de ganhar importância no elenco.`,
              ])
            : pickText([
                `A negociação aproxima a necessidade do ${target.name} para a posição do momento vivido por ${player.name}.`,
                `O perfil de ${player.name} entrou nos planos do ${target.name}, que decidiu avançar para reforçar o setor.`,
                `${target.name} identificou em ${player.name} uma opção compatível com o que procura para a posição nesta temporada.`,
              ]);

    const roleText = targetRole === 'ESTRELA'
      ? pickText([
          `A projeção é de protagonismo: o clube espera que ele assuma responsabilidade desde o início.`,
          `O planejamento reserva a ele um papel central, com expectativa de influência imediata no setor.`,
        ])
      : targetRole === 'TITULAR'
        ? pickText([
            `A chegada prevê disputa direta por uma vaga entre os titulares.`,
            `A comissão técnica o considera candidato a integrar o onze inicial, embora a posição ainda precise ser conquistada em campo.`,
          ])
        : targetRole === 'ROTAÇÃO'
          ? pickText([
              `A princípio, será uma opção para ampliar a rotação e oferecer alternativas durante a temporada.`,
              `O primeiro objetivo será ganhar espaço na rotação e transformar as oportunidades em minutos regulares.`,
            ])
          : pickText([
              `O plano é integrá-lo gradualmente, sem promessa de titularidade imediata.`,
              `A adaptação será progressiva, e o espaço no elenco dependerá do rendimento nos primeiros meses.`,
            ]);

    const tierDifference = leagueTierScore(target) - currentLevel;
    const competitionText = tierDifference > 4
      ? pickText([
          `O novo destino eleva o nível de exigência e coloca ${player.name} diante de uma concorrência mais forte.`,
          `A mudança representa um salto competitivo; a adaptação ao ritmo e à pressão do novo clube será parte central do desafio.`,
        ])
      : tierDifference < -4
        ? pickText([
            `O movimento busca um cenário em que ${player.name} possa assumir responsabilidades mais claras e ter participação frequente.`,
            `No novo patamar competitivo, a expectativa é que o jogador encontre um papel mais definido dentro do elenco.`,
          ])
        : pickText([
            `A transferência mantém o jogador em uma faixa competitiva semelhante, mas muda a disputa interna por espaço.`,
            `O nível do desafio permanece próximo; o que muda é o projeto esportivo e a concorrência pela posição.`,
          ]);
    const transferNarrative = `${motivationText} ${roleText} ${competitionText}`;

    newMoves.push({
      id: `world-transfer-${season}-${player.id}-${target.id}`,
      playerId: player.id,
      playerName: player.name,
      fromClubId,
      toClubId: target.id,
      season,
      weeklySalaryBRL,
      reason: transferNarrative,
    });
    destinationCounts.set(target.id, (destinationCounts.get(target.id) ?? 0) + 1);
  }
  return newMoves;
}
