import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import BannerCarousel from './BannerCarousel';
import { getServiceCategoryId, resolveBannerNavigation } from '../home/serviceCategories';
import useDashboardCategories from '../hooks/useDashboardCategories';
import { loadBannerCarouselForScreen } from '../services/bannerService';
import { HOME_COPY as T } from '../content/home';

const BANNER_COPY = {
  label: T.offersLabel,
  open: T.openOffer,
  of: T.of,
  show: T.showOffer,
  pause: T.pauseOffers,
  play: T.playOffers,
};

/** Inner-section banners for a service page, filtered the same way as the app. */
export default function InnerSectionBanners({ screen, serviceKey }) {
  const navigate = useNavigate();
  const { categories } = useDashboardCategories();
  const serviceCategoryId = getServiceCategoryId(categories, serviceKey);
  const [items, setItems] = useState([]);

  useEffect(() => {
    let alive = true;
    loadBannerCarouselForScreen(screen, serviceCategoryId).then((next) => {
      if (alive) setItems(Array.isArray(next) ? next : []);
    });
    return () => {
      alive = false;
    };
  }, [screen, serviceCategoryId]);

  if (!items.length) return null;

  const openBanner = (item) => {
    const target = resolveBannerNavigation(item);
    if (!target) return;
    if (target.external) {
      window.open(target.href, '_blank', 'noopener,noreferrer');
      return;
    }
    navigate(target.path);
  };

  return (
    <div className="inner-banners-slot">
      <section className="inner-banners" aria-label={BANNER_COPY.label}>
        <BannerCarousel
          className="am-banner--inner"
          items={items}
          onSelect={openBanner}
          copy={BANNER_COPY}
          interval={5500}
        />
      </section>
    </div>
  );
}
