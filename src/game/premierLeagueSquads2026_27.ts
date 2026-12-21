import type { Position } from './types';
/**
 * Official Premier League 2026/27 club squad names and broad positions.
 * Source: Premier League club squad pages, season selector 2026/27 (checked 21 Dec 2026).
 * The league publishes squad membership/positions; age and Copero Overall for new names
 * are game defaults, not official ratings or biographical claims. Existing IDs/ratings
 * are retained where a player was already present in Copero.
 */
export interface PremierLeagueRosterEntry { clubId: string; name: string; position: Position; nationality?: string }
type SquadGroups = Record<Position, string[]>;
const SQUADS: Record<string, SquadGroups> = {
  'arsenal': {
    GOL: ["David Raya", "Kepa Arrizabalaga", "Illan Meslier", "Jack Porter"],
    ZAG: ["William Saliba", "Cristhian Mosquera", "Ben White", "Piero Hincapié", "Gabriel Magalhães", "Jurriën Timber", "Ezri Konsa", "Riccardo Calafiori", "Myles Lewis-Skelly", "Marcell Washington", "Marli Salmon", "Josh Ogunnaike"],
    VOL: ["Declan Rice", "Martín Zubimendi", "Bruno Guimarães"],
    MEI: ["Martin Ødegaard", "Eberechi Eze", "Mikel Merino", "Ife Ibrahim", "Theo Julienne", "Maalik Hashi"],
    ATA: ["Bukayo Saka", "Viktor Gyökeres", "Christos Tzolis", "Noni Madueke", "Kai Havertz", "Andre Harriman-Annous", "Ceadach O’Neill", "Max Dowman"],
  },
  'aston-villa': {
    GOL: ["Zion Suzuki", "Marco Bizot", "James Wright", "Owen Asemota"],
    ZAG: ["Matty Cash", "Victor Lindelöf", "Taylor Harwood-Bellis", "Tyrone Mings", "Matteo Ruggeri", "Pau Torres", "Ian Maatsen", "Aaron Wan-Bissaka", "Modou Keba Cissé"],
    VOL: ["Boubacar Kamara", "Amadou Onana", "Lamare Bogarde", "João Gomes"],
    MEI: ["Ross Barkley", "John McGinn", "Emiliano Buendía", "Leon Goretzka", "Johan Manzambi", "George Hemmings"],
    ATA: ["Nicolas Jackson", "Alejandro Garnacho", "Tammy Abraham", "Ibrahim Mbaye", "Brian Madjo", "Alysson"],
  },
  'bournemouth': {
    GOL: ["Djordje Petrović", "Fraser Forster", "Michele Di Gregorio", "Mack Allan"],
    ZAG: ["Julián Araujo", "Adrien Truffert", "James Hill", "Julio Soler", "António Silva", "Adam Smith", "Bafodé Diakité", "Max Aarons", "Veljko Milosavljević", "Harold William"],
    VOL: ["Lewis Cook", "Tyler Adams", "Ryan Christie"],
    MEI: ["David Brooks", "Alex Scott", "Marcus Tavernier", "Juanlu Sánchez", "Alex Tóth", "Malcom DaCosta", "Charlie Stevens"],
    ATA: ["Evanilson", "Ben Gannon-Doak", "Justin Kluivert", "Amine Adli", "Junior Kroupi", "Daniel Jebbison", "Álvaro Rodríguez", "Rayan"],
  },
  'brentford': {
    GOL: ["Caoimhín Kelleher", "Hákon Valdimarsson", "Ellery Balcombe"],
    ZAG: ["Aaron Hickey", "Rico Henry", "Sepp van den Berg", "Kristoffer Ajer", "Nathan Collins", "El Hadji Malick Diouf", "Michael Kayode", "Kim Ji-Soo", "Jannik Schuster", "Benjamin Fredrick"],
    VOL: ["Yehor Yarmoliuk", "Mathias Jensen", "Antoni Milambo", "Mamadou Sangaré", "Vitaly Janelt"],
    MEI: ["Kevin Schade", "Josh Dasilva", "Fábio Carvalho", "Mikkel Damsgaard"],
    ATA: ["Igor Thiago", "Dango Ouattara", "Callum Wilson", "Jaidon Anthony", "Keane Lewis-Potter", "Gustavo Nunes", "Kaye Furo"],
  },
  'brighton': {
    GOL: ["Bart Verbruggen", "Jason Steele", "Tom McGill", "Steven Hall"],
    ZAG: ["Jaouen Hadjam", "Pascal Struijk", "Lewis Dunk", "Costinha", "Olivier Boscagli", "Ferdi Kadıoğlu", "Maxim De Cuyper", "Michael Svoboda", "Luka Vušković", "Tate Ferdinand"],
    VOL: ["Jack Hinshelwood", "Chema Andrés", "Yasin Ayari", "Mats Wieffer", "Malick Yalcouyé"],
    MEI: ["Kaoru Mitoma", "Pascal Groß", "Diego Gómez", "Matt O’Riley", "Nehemiah Oriola", "Shane Nti", "Younes Ibrahim"],
    ATA: ["Stefanos Tzimas", "Georginio Rutter", "Yankuba Minteh", "Promise David", "Ibrahim Osman", "Charalampos Kostoulas", "Evan Ferguson", "Zadok Yohanna", "Femi Azeez"],
  },
  'chelsea': {
    GOL: ["Emiliano Martínez", "Teddy Sharman-Lowe", "Mike Penders", "Gabriel Slonina"],
    ZAG: ["Marco Palestra", "Wesley Fofana", "Maxence Lacroix", "Levi Colwill", "Jorrel Hato", "Reece James", "Malo Gusto", "Pep Chavarría", "Aaron Anselmino", "Josh Acheampong", "Olutayo Subuloye"],
    VOL: ["Moisés Caicedo", "Jordan Henderson", "Roméo Lavia", "Valentín Barco"],
    MEI: ["Cole Palmer", "Morgan Rogers", "Geovany Quenda", "Reggie Watson", "Mahdi Nicoll-Jazuli"],
    ATA: ["Pedro Neto", "João Pedro", "Jamie Gittens", "Danny Welbeck", "Emmanuel Emegha", "Estêvão"],
  },
  'coventry-city': {
    GOL: ["Ben Wilson", "Carl Rushworth", "Dan Bentley"],
    ZAG: ["Ethan Pinnock", "Jay Dasilva", "Bobby Thomas", "Stephen Mfuni", "Kaine Kesler-Hayden", "Jake Bidwell", "Joël Latibeaudiere", "Aurèle Amenda", "Luke Woolfenden", "Milan van Ewijk"],
    VOL: ["Matt Grimes", "Frank Onyeka", "Josh Eccles"],
    MEI: ["Jack Rudoni", "Tatsuhiro Sakamoto", "Caleb Yirenkyi", "Ephron Mason-Clark", "Victor Torp", "Gustavo Hamer"],
    ATA: ["Ellis Simms", "Haji Wright", "Taiwo Awoniyi", "Loum Tchaouna", "Brandon Thomas-Asante", "Yann Gboho", "Sidiki Chérif"],
  },
  'crystal-palace': {
    GOL: ["Dean Henderson", "Remi Matthews", "Walter Benítez", "Lucca Benetton"],
    ZAG: ["Tyrick Mitchell", "Chadi Riad", "Axel Disasi", "Jaydee Canvot", "Takehiro Tomiyasu", "Honest Ahanor", "Anan Khalaili", "Chris Richards", "Óscar Mingueza", "Ben Chilwell", "Caleb Kporha", "Dean Benamar", "Charlie Walker-Smith", "George King", "Nathanael James Kalembo"],
    VOL: ["Jefferson Lerma", "Will Hughes", "Adam Wharton", "Quinten Timber", "Cheick Doucouré"],
    MEI: ["Yéremy Pino", "Daichi Kamada", "Darío Osorio", "Sebastian Williams"],
    ATA: ["Ismaïla Sarr", "Eddie Nketiah", "Dwight McNeil", "Zavier Gozo", "Jean-Philippe Mateta", "Jørgen Strand Larsen", "Evann Guessand"],
  },
  'everton': {
    GOL: ["Jordan Pickford", "Mark Travers", "Tom King"],
    ZAG: ["Jarrad Branthwaite", "Michael Keane", "James Tarkowski", "Jake O’Brien", "Vitalii Mykolenko"],
    VOL: ["Ainsley Maitland-Niles", "Christian Nørgaard", "James Garner", "Harrison Armstrong", "Merlin Röhl"],
    MEI: ["Kiernan Dewsbury-Hall", "Jack Grealish", "Charly Alcaraz", "Hayden Hackney", "Malik Olayiwola", "Harvey Foster"],
    ATA: ["Thierno Barry", "Tyrique George", "Tyler Dibling", "Brennan Johnson", "Braiden Graham"],
  },
  'fulham': {
    GOL: ["Bernd Leno", "Benjamin Lecomte", "Alex Borto", "Dino Kaiser"],
    ZAG: ["Kenny Tete", "Calvin Bassey", "Jorge Cuenca", "Joachim Andersen", "Timothy Castagne", "David Affengruber", "Antonee Robinson"],
    VOL: ["Harrison Reed", "Hugo Larsson", "Sander Berge", "Shea Charles", "Manuel Ángel"],
    MEI: ["César Palacios", "Tom Cairney", "Oscar Bobb", "Josh King", "Ryan Sessegnon", "Emile Smith Rowe", "Chibby Nwoko", "Dan Casey"],
    ATA: ["Gonzalo García", "Rodrigo Muniz", "Kevin", "Alex Iwobi", "Jonah Kusi-Asare", "Macaulay Zepa"],
  },
  'hull-city': {
    GOL: ["Jack Butland", "Dillon Phillips", "Konstantinos Tzolakis", "Archie Howard"],
    ZAG: ["Lewie Coyle", "Ryan Giles", "Charlie Hughes", "Semi Ajayi", "John Egan", "Paddy McNair", "Brooke Norton-Cuffy", "Lucas Herrington", "Matt Targett", "Nobel Mendy"],
    VOL: ["Hidemasa Morita", "Eliot Matazo", "Jens Hjertø-Dahl", "Darko Gyabi", "Regan Slater", "Lucas Gourna-Douath", "Tim Iroegbunam"],
    MEI: ["Oscar Zambrano", "Elliot Stroud", "Matt Crooks", "Kieran Dowell", "Abdulkadir Ömür", "Christos Mouzakitis"],
    ATA: ["Sorba Thomas", "Oliver McBurnie", "Mohamed Belloumi", "Joe Gelhardt", "Ilyas Ansah", "Robinio Vaz", "Mohamed-Ali Cho"],
  },
  'ipswich-town': {
    GOL: ["Alex Palmer", "David Button", "Christian Walton", "Kjell Scherpen"],
    ZAG: ["Darnell Furlong", "Leif Davis", "Cédric Kipré", "Issa Diop", "Jacob Greaves", "Dara O’Shea", "Abdoul Ouattara"],
    VOL: ["Azor Matusiwa", "Florentino", "Sasa Lukic", "Exequiel Palacios"],
    MEI: ["Julio Enciso", "Jack Taylor", "Kasey McAteer", "Marcelino Núñez", "Anis Mehmeti", "Charlie Compton"],
    ATA: ["Abdul Fatawu", "Sindre Egeli", "Zian Flemming", "Jaden Philogene", "Emersonn", "Chuba Akpom", "Daizen Maeda", "Jack Clarke"],
  },
  'leeds-united': {
    GOL: ["James Trafford", "Michael Zetterer", "Alex Cairns", "Rory Mahady", "Darryl Ombang"],
    ZAG: ["Jayden Bogle", "Gabriel Gudmundsson", "Tarik Muharemović", "Joe Rodon", "Jaka Bijol", "James Justin", "Melvin Bard", "Nico Elvedi", "Jayden Lienou"],
    VOL: ["Ethan Ampadu", "Sean Longstaff", "Ao Tanaka", "Ilia Gruev"],
    MEI: ["Brenden Aaronson", "Anton Stach", "Rhys Chadwick", "Alfie Cresswell", "Callum Mills"],
    ATA: ["Daniel James", "Dominic Calvert-Lewin", "Harry Wilson", "Lukas Nmecha", "Noah Okafor", "Jean-Matteo Bahoya"],
  },
  'liverpool': {
    GOL: ["Alisson Becker", "Giorgi Mamardashvili", "Freddie Woodman", "Vítězslav Jaroš", "Harvey Davies"],
    ZAG: ["Joe Gomez", "Virgil van Dijk", "Jérémy Jacquet", "Milos Kerkez", "Conor Bradley", "Giovanni Leoni", "Kostas Tsimikas", "Jeremie Frimpong", "Ronald Araújo", "Luke Chambers", "Talla Ndiaye", "Wellity Lucky"],
    VOL: ["Wataru Endo", "Alexis Mac Allister", "Ryan Gravenberch", "James McConnell"],
    MEI: ["Florian Wirtz", "Dominik Szoboszlai", "Trey Nyoni", "Michael Laffey"],
    ATA: ["Alexander Isak", "Federico Chiesa", "Cody Gakpo", "Hugo Ekitike", "Victor Muñoz", "Bradley Barcola", "Lewis Koumas", "Rio Ngumoha", "Jayden Danns", "Joshua Sonni-Lambie"],
  },
  'manchester-city': {
    GOL: ["Gianluigi Donnarumma", "Marcus Bettinelli", "Gerónimo Rulli", "Max-Edgar Chabot"],
    ZAG: ["Rúben Dias", "Marc Guéhi", "Rayan Aït-Nouri", "Vitor Reis", "Joško Gvardiol", "Nico O’Reilly", "Abdukodir Khusanov", "Kaden Braithwaite", "Rico Lewis"],
    VOL: ["Elliot Anderson", "Mateo Kovačić", "Matheus Nunes", "Ayyoub Bouaddi"],
    MEI: ["Rayan Cherki", "Enzo Fernández", "Phil Foden", "Floyd Samba", "Dexter Oliver"],
    ATA: ["Iliman Ndiaye", "Erling Haaland", "Jérémy Doku", "Allan", "Antoine Semenyo", "Ryan McAidoo"],
  },
  'manchester-united': {
    GOL: ["Senne Lammens", "Karl Darlow", "Tom Heaton", "Dermot Mee"],
    ZAG: ["Diogo Dalot", "Noussair Mazraoui", "Matthijs de Ligt", "Harry Maguire", "Lisandro Martínez", "Patrick Dorgu", "Leny Yoro", "Luke Shaw", "Ayden Heaven", "Harry Amass", "Jaydan Kamason", "Daniel Armer", "Reece Munro", "Richard Eckersley"],
    VOL: ["Andrey Santos", "Carlos Baleba", "Manuel Ugarte", "Kobbie Mainoo"],
    MEI: ["Mason Mount", "Bruno Fernandes", "Youri Tielemans", "Jack Fletcher", "Tyler Fletcher", "Jim Thwaites"],
    ATA: ["Marcus Rashford", "Matheus Cunha", "Joshua Zirkzee", "Amad Diallo", "Bryan Mbeumo", "Tynan Thompson", "Benjamin Šeško", "Shea Lacey"],
  },
  'newcastle': {
    GOL: ["Nick Pope", "Lukáš Horníček", "Ewen Jaouen", "Mark Gillespie"],
    ZAG: ["Tino Livramento", "Lewis Hall", "Sven Botman", "Fabian Schär", "Malick Thiaw", "Dan Burn", "Amar Dedić", "Miodrag Pivas"],
    VOL: ["Nico González", "Joelinton", "Sean Steur", "Joe Willock", "Lewis Miley"],
    MEI: ["Aladji Bamba", "Harvey Barnes", "Jacob Murphy", "Jacob Ramsey", "Mason Miley"],
    ATA: ["Yoane Wissa", "William Osula", "Bazoumana Touré", "Anthony Elanga", "Matías Fernández-Pardo", "Kyran Thompson", "Vakhtang Salia", "Afner Ca", "Michael Mills"],
  },
  'nottingham-forest': {
    GOL: ["John Victor", "Matz Sels", "Steven Benda"],
    ZAG: ["Ousmane Diomande", "Neco Williams", "Murillo", "Jair Cunha", "Luca Netz", "Daniel Muñoz", "Nikola Milenković", "Ola Aina", "Nicolò Savona"],
    VOL: ["Ibrahim Sangaré", "Nicolás Domínguez", "Xaver Schlager", "Ryan Yates"],
    MEI: ["Morgan Gibbs-White", "James McAtee", "Grady McDonnell"],
    ATA: ["Callum Hudson-Odoi", "Chris Wood", "Igor Jesus", "Dan Ndoye", "Arnaud Kalimuendo", "Liam Delap"],
  },
  'tottenham': {
    GOL: ["Antonín Kinský", "Martin Dúbravka", "Brandon Austin", "Luca Gunter"],
    ZAG: ["Andy Robertson", "Tosin Adarabioyo", "Marcos Senesi", "Jan Paul van Hecke", "Destiny Udogie", "Pedro Porro", "Ben Davies", "Micky van de Ven"],
    VOL: ["Archie Gray", "Lucas Bergvall", "Sandro Tonali", "Mateus Fernandes", "Rodrigo Bentancur"],
    MEI: ["Xavi Simons", "Conor Gallagher", "James Maddison", "Mohammed Kudus", "Dejan Kulusevski", "Mykhailo Mudryk", "Callum Olusesi", "Luca Williams-Barnett"],
    ATA: ["Richarlison", "Mathys Tel", "Sávio", "Dominic Solanke", "Omar Marmoush", "Wilson Odobert"],
  },
  'sunderland': {
    GOL: ["Simon Moore", "Robin Roefs", "Melker Ellborg", "Joe Cowan"],
    ZAG: ["Kevin Danso", "Dan Ballard", "Dayann Méthalie", "Thomas Meunier", "Omar Alderete", "Reinildo Mandava", "Nordi Mukiele", "Trai Hume", "Jenson Jones"],
    VOL: ["Alan Browne", "Luke O’Nien", "Habib Diarra", "Noah Sadiki", "Granit Xhaka"],
    MEI: ["Chris Rigg", "Enzo Le Fée", "Jules Ahoka", "Jack Whittaker", "Archie Lightfoot", "Tom Proctor"],
    ATA: ["Chemsdine Talbi", "Brian Brobbey", "Nilson Angulo", "Romaine Mundle", "Wilson Isidor", "Jocelin Ta Bi", "Malick Fofana", "Trey Samuel-Ogunsuyi", "Felix Scott", "Juan Angulo", "Tymur Tutierov"],
  },
};

export const PREMIER_LEAGUE_SQUAD_2026_27: PremierLeagueRosterEntry[] = Object.entries(SQUADS)
  .flatMap(([clubId, groups]) => (Object.entries(groups) as Array<[Position, string[]]>)
    .flatMap(([position, names]) => names.map((name) => ({ clubId, name, position }))));
