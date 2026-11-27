import test from 'node:test';
import assert from 'node:assert/strict';
import { createApiServer } from '../apps/api/server.mjs';
import { recommendCourses, recommendationScore } from '../shared/course-recommendations.mjs';

const course = (id, overrides = {}) => ({
  id,
  title:id,
  subtitle:'课程简介',
  category:'创作实训',
  thumbnailUrl:'https://cdn.example/cover.webp',
  durationMinutes:30,
  previewSteps:['开始'],
  permittedDeliveryModes:['CANVAS'],
  purchaseCount:0,
  recommendationWeight:0,
  ...overrides,
});

test('recommendation prioritizes editorial weight, then popularity, completeness and dual-workspace value', () => {
  const editorial = course('editorial', {recommendationWeight:10, purchaseCount:0});
  const popular = course('popular', {purchaseCount:500});
  const dual = course('dual', {permittedDeliveryModes:['CANVAS','VIBECODING']});
  const sparse = course('sparse', {subtitle:'', thumbnailUrl:null, durationMinutes:null, previewSteps:[]});

  assert.ok(recommendationScore(editorial) > recommendationScore(popular));
  assert.ok(recommendationScore(popular) > recommendationScore(dual));
  assert.ok(recommendationScore(dual) > recommendationScore(sparse));
  assert.deepEqual(recommendCourses([sparse, dual, popular, editorial]).map(item => item.id),
    ['editorial', 'popular', 'dual', 'sparse']);
});

test('recommended ordering is deterministic and preserves backend order on ties', () => {
  const first = course('first');
  const second = course('second');
  assert.deepEqual(recommendCourses([first, second]), [first, second]);
  assert.deepEqual(recommendCourses([first, second]), recommendCourses([first, second]));
});

test('recommended catalog API returns ranked courses and recommendation weights', async t => {
  const catalog = [
    course('ordinary', {purchaseCount:10}),
    course('featured', {recommendationWeight:25, purchaseCount:0}),
  ];
  const server = createApiServer({catalog});
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/catalog/courses?sort=recommended`);
  assert.equal(response.status, 200);
  const items = (await response.json()).data.items;
  assert.deepEqual(items.map(item => item.id), ['featured', 'ordinary']);
  assert.deepEqual(items.map(item => item.recommendationWeight), [25, 0]);
});
