const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function recommendationScore(course) {
  const editorialWeight = finiteNumber(course?.recommendationWeight);
  const purchaseCount = finiteNumber(course?.purchaseCount);
  const categories = Array.isArray(course?.categories)
    ? course.categories.filter(value => typeof value === 'string' && value.trim())
    : [];
  const previewSteps = Array.isArray(course?.previewSteps) ? course.previewSteps : [];
  const completeness = [
    course?.thumbnailUrl || course?.bannerUrl,
    course?.subtitle,
    finiteNumber(course?.durationMinutes) > 0,
    previewSteps.length > 0 || (Array.isArray(course?.steps) && course.steps.length > 0),
    categories.length > 0 || course?.category,
  ].filter(Boolean).length;
  const modes = Array.isArray(course?.permittedDeliveryModes)
    ? course.permittedDeliveryModes
    : [];
  const weight = editorialWeight == null ? 0 : clamp(editorialWeight, 0, 100);
  const popularity = purchaseCount == null || purchaseCount < 0 ? 0 : Math.log1p(purchaseCount);
  const dualWorkspace = modes.includes('CANVAS') && modes.includes('VIBECODING') ? 1 : 0;
  return weight * 100 + popularity * 8 + completeness * 4 + dualWorkspace * 6;
}

export function recommendCourses(courses) {
  if (!Array.isArray(courses)) return [];
  return courses
    .map((course, order) => ({course, order, score:recommendationScore(course)}))
    .sort((left, right) => right.score - left.score || left.order - right.order)
    .map(entry => entry.course);
}
