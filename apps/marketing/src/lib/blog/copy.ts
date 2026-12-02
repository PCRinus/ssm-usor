// Null until his LinkedIn profile shows his SSM Ușor role (ADR 047); the line then becomes a link.
export const reviewerLinkedIn: string | null = null;

export const blogCopy = {
  name: 'Blog',
  home: 'Acasă',
  title: 'Blog: SSM, SU și servicii externe | SSM Ușor',
  heading: 'Blog',
  description:
    'Ce cere legea serviciilor externe de prevenire și protecție: abilitare, rapoarte, instruiri și situații de urgență, cu actele și articolele pe care se sprijină.',
  feedTitle: 'Blogul SSM Ușor',
  allPosts: 'Toate articolele',
  topicsLabel: 'Subiecte',
  author: 'Echipa SSM Ușor',
  reviewedBy: 'revizuit de',
  reviewer: 'Mircea Casapu',
  reviewerRole: 'co-fondator SSM Ușor',
  updatedOn: 'actualizat pe',
  moreToRead: 'Mai citește',
  signup: {
    title: 'Conturile se deschid în curând.',
    text: 'Îți scriem în ziua în care poți crea cont.',
  },
  sources: 'Surse',
  contents: 'Cuprins',
  photo: 'Foto',
  notFoundCard: {
    title: 'Blog',
    text: 'Ce cere legea serviciilor externe, cu articolele ei.',
  },
};

/** The <title> keeps the brand only while it stays within a search result's width. */
export function postTitle(title: string): string {
  const branded = `${title} | SSM Ușor`;
  return branded.length <= 65 ? branded : title;
}
