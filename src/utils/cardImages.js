const toUniqueSources = sources => [...new Set(sources.filter(Boolean))];

export function getCardImageSources(spot, style = 'illust') {
  const photo = spot.photoImage || spot.image || '';
  const originalPath = spot.image || photo;
  const basename = originalPath.split(/[?#]/, 1)[0].split('/').pop()?.replace(/\.[^.]+$/, '');
  const basenameIllustration = basename ? `/images/spots-illust/${basename}.webp` : '';

  if (style === 'photo') return toUniqueSources([photo, spot.ukiyoeImage]);
  return toUniqueSources([basenameIllustration, spot.ukiyoeImage, photo]);
}
