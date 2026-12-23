import { founder } from '../../components/site/copy';

export const reviewerLinkedIn = founder.linkedin;

export const blogCopy = {
  name: 'Blog',
  title: 'Blog: SSM, SU și servicii externe | SSM Ușor',
  heading: 'Blog',
  description:
    'Ce cere legea serviciilor externe de prevenire și protecție: abilitare, rapoarte, instruiri și situații de urgență, cu actele și articolele pe care se sprijină.',
  feedTitle: 'Blogul SSM Ușor',
  allPosts: 'Toate articolele',
  topicsLabel: 'Subiecte',
  author: 'Echipa SSM Ușor',
  reviewedBy: 'revizuit de',
  reviewer: founder.name,
  reviewerRole: founder.role,
  updatedOn: 'actualizat pe',
  moreToRead: 'Mai citește',
  guides: 'De citit pe blog',
  resources: { label: 'Pe același subiect', features: 'În SSM Ușor' },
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
