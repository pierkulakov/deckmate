import { expect, it } from 'vitest';
import { cardsLongestTitleFirst, matchCardDetail } from '../server/activity.ts';

const cards = [{ id: 'card:one', title: 'Lantern' }, { id: 'card:two', title: 'Lantern keeper' }];

it('matches the longest card title first, so a prefix title cannot shadow a longer one', () => {
  const sorted = cardsLongestTitleFirst(cards);
  expect(matchCardDetail('Lantern keeper: State: started → review', sorted))
    .toMatchObject({ id: 'card:two', change: 'State: started → review' });
  expect(matchCardDetail('Lantern: Deck: World → Sound', sorted))
    .toMatchObject({ id: 'card:one', change: 'Deck: World → Sound' });
  expect(matchCardDetail('Board: “Title”', sorted)).toBeNull();
});
