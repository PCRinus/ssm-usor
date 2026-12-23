import { topicNames } from './routes';
import type { Topic } from './topics';

export interface CardNode {
  type: string;
  props: {
    style?: Record<string, string | number>;
    children?: (CardNode | string)[] | string;
  } & Record<string, unknown>;
}

const ink = '#18342e';
const ink2 = '#56645e';
const cream = '#f8f7f1';
const lime = '#b6d86f';

const node = (
  type: string,
  style: Record<string, string | number>,
  children?: CardNode['props']['children'],
  extra: Record<string, unknown> = {}
): CardNode => ({ type, props: { style, children, ...extra } });

function titleSize(title: string): number {
  if (title.length <= 30) return 96;
  if (title.length <= 60) return 80;
  return 72;
}

export function cardLayout({
  title,
  topics,
  logoSrc,
}: {
  title: string;
  topics: Topic[];
  logoSrc: string;
}): CardNode {
  return node(
    'div',
    {
      display: 'flex',
      flexDirection: 'column',
      width: 1200,
      height: 630,
      background: cream,
      color: ink,
      fontFamily: 'Inter, Inter Ext',
    },
    [
      node(
        'div',
        {
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          flexGrow: 1,
          padding: '64px 72px 44px',
        },
        [
          node('div', { display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }, [
            node(
              'div',
              {
                padding: '10px 22px',
                borderRadius: 999,
                background: ink,
                color: cream,
                fontSize: 26,
                fontWeight: 600,
              },
              topicNames(topics)
            ),
            node(
              'div',
              {
                maxWidth: 1056,
                marginTop: 40,
                fontFamily: 'Inter Tight, Inter Tight Ext',
                fontSize: titleSize(title),
                fontWeight: 600,
                lineHeight: 1.06,
                letterSpacing: '-0.025em',
                textWrap: 'balance',
              },
              title
            ),
          ]),
          node('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' }, [
            node('img', { width: 246, height: 82 }, undefined, {
              src: logoSrc,
              width: 246,
              height: 82,
            }),
            node('div', { color: ink2, fontSize: 26, fontWeight: 500 }, 'ssmusor.ro/blog'),
          ]),
        ]
      ),
      node('div', { width: 1200, height: 16, background: lime }),
    ]
  );
}
