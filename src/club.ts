/**
 * Informations du club (affichées dans « À propos »).
 * Source : https://www.esn-seraing.be/
 */
export const CLUB = {
  name: 'Ecole Seraing Natation',
  short: 'ESN Seraing',
  legal: 'Ecole Seraing Natation ASBL',
  address: 'Avenue des Puddleurs 53, 4100 Seraing',
  phone: '04 338 15 52',
  email: 'info@esn-seraing.be',
  website: 'https://www.esn-seraing.be/',
  founded: 1976,
  pool: 'Piscine olympique (50 m)',
  sections: ['Natation sportive', 'Masters', 'Natation artistique', 'Water-polo', 'École de nage', 'École sportive'],
  /** Le club dans les feuilles des compétitions (« Ecole Seraing Natation a.s.b.l. », « Esn »). */
  match: /seraing|\besn\b/i,
  /** Nageur du club dans une feuille ou un fichier de résultats (pour l'ajouter à la liste). */
  member: /ecole\s+seraing|^esn$/i,
  /**
   * Équipe du district Liège-Namur-Luxembourg (code « DLNL ») : à certaines compétitions (Lux Christmas
   * Cup), des nageurs du club sont engagés sous ses couleurs et non sous celles de l'ESN. Ses lignes ne
   * comptent que pour un nageur de la liste du club (même nom, même année) ; jamais pour en ajouter un.
   */
  team: /\bdlnl\b|^\s*district\b|\bdistrict\s+l\.?n\.?l\b|li[eè]ge[\s-]+namur[\s-]+lux/i,
  /** Ligne d'un nageur de la liste du club dans une feuille : le club ou l'équipe du district (nom et année vérifiés à part). */
  lines: /seraing|\besn\b|\bdlnl\b|\bdistrict\s+l\.?n\.?l\b/i,
  /**
   * Pays des compétitions suivies sur live.swimrankings.net : le site range chaque compétition sous le
   * pays de l'organisateur. Belgique, et Luxembourg où le club va souvent (Euromeet, CIJ Meet,
   * Diddeleng, Ettelbruck, Christmas Cup) : liste courte, lue en entier à chaque recherche.
   */
  liveNations: ['BEL', 'LUX'] as readonly string[],
  /** Calendrier complet des compétitions en Belgique (saison en cours), ouvert dans le navigateur. */
  belgianCalendar: 'https://www.swimrankings.net/index.php?page=CalendarList&Nation=BEL&nationId=0&SubPage=CURRENT',
  /**
   * Clé de la liste et de l'historique du club (fichiers chiffrés de public/data).
   * Application ouverte à tous, sans connexion (décision du club) : la clé est
   * intégrée et publique. Le chiffrement sert seulement à ce que les noms des
   * nageurs ne soient pas lisibles en clair dans le dépôt ni indexés par les
   * moteurs de recherche. Nouvelle clé (scripts/roster.mjs) : la changer ici.
   */
  accessKey: 'ESN-2DY4-YWJF',
};
