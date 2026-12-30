import { ArrowRight, Pill } from 'lucide-react';
import { Button, ConcernCarousel, Rail, RailItem, Reveal, SectionHeader, Tile } from './ui';
import { resolveImageUrl } from '../home/catalog';
import OurDoctorCard from './OurDoctorCard';
import ProductCard from './ProductCard';
import { HOME_COPY as T } from '../content/home';
import { getDoctorId } from '../consult/doctors';
import '../design/pages/home-pair.css';
import '../design/pages/home.css';

/** Homepage "View all" button. */
export function ViewAll({ onClick, label, plain = false, className }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      className={[plain ? 'hm-doctor-head__link' : '', className].filter(Boolean).join(' ') || undefined}
      onClick={onClick}
      trailingIcon={<ArrowRight size={16} aria-hidden />}
    >
      {T.viewAll}
      <span className="am-sr-only"> {label}</span>
    </Button>
  );
}

/** Sits under a section so View all is not tucked into the header. */
export function ViewAllRow({ onClick, label }) {
  if (!onClick) return null;
  return (
    <div className="am-view-all-row">
      <ViewAll plain label={label} onClick={onClick} />
    </div>
  );
}

/** Brand tiles with a matching View all tile pinned at the end of the row. */
export function BrandRail({ brands, label = T.brandsTitle }) {
  return (
    <div className="hm-brands-row">
      <ConcernCarousel label={label}>
        {brands.map((item) => (
          <Tile
            key={item.id}
            className="hm-brand-tile"
            image={item.image_url || resolveImageUrl(item)}
            icon={Pill}
            label={item.name}
            to={`/products/category?mode=both&brand=${item.id}&name=${encodeURIComponent(item.name)}`}
          />
        ))}
      </ConcernCarousel>
      <ul className="am-concerns__track hm-brands-end">
        <Tile
          className="hm-brand-tile hm-brand-tile--all"
          icon={ArrowRight}
          label={
            <>
              {T.viewAll}
              <span className="am-sr-only"> {label}</span>
            </>
          }
          to="/products/category?mode=both&name=Brands"
        />
      </ul>
    </div>
  );
}

/** Homepage rail header (eyebrow + title, description). View all is the last card of the section. */
export function DoctorRailHeader({ id, eyebrow, title, description, reserveEyebrow = false }) {
  return (
    <div className="hm-doctor-head">
      <div className="hm-doctor-head__row">
        <div className="hm-doctor-head__lead">
          {eyebrow ? (
            <p className="am-eyebrow">{eyebrow}</p>
          ) : reserveEyebrow ? (
            <p className="am-eyebrow" aria-hidden="true">
              &nbsp;
            </p>
          ) : null}
          <h2 id={id} className="hm-doctor-head__title">
            {title}
          </h2>
        </div>
      </div>
      {description ? <p className="hm-doctor-head__desc">{description}</p> : null}
    </div>
  );
}

/** Homepage product rail: auto-scrolling rail of product-size ProductCards. */
export function HomeProductRail({ items, label, auto = true, onViewAll }) {
  return (
    <Rail label={label} auto={auto} onViewAll={onViewAll}>
      {items.map((item) => (
        <RailItem key={`${item.variant_id || item.id}`} size="product">
          <ProductCard item={item} />
        </RailItem>
      ))}
    </Rail>
  );
}

/**
 * Homepage product panels (Medicines / Products ...): two per row, an odd last panel spans
 * the row. `panels`: [{ key, title, description, items, onViewAll }]. Must sit inside `.hm-page`.
 */
export function HomeProductPanels({ panels, idPrefix = 'hm-panel' }) {
  const list = panels.filter((panel) => panel.items?.length > 0);
  if (!list.length) return null;
  return (
    <div className="hm-product-row hm-product-grid">
      {list.map((panel) => (
        <Reveal as="section" key={panel.key} className="hm-section hm-products" aria-labelledby={`${idPrefix}-${panel.key}`}>
          <DoctorRailHeader
            id={`${idPrefix}-${panel.key}`}
            title={panel.title}
            description={panel.description}
          />
          <HomeProductRail items={panel.items} label={panel.title} onViewAll={panel.onViewAll} />
        </Reveal>
      ))}
    </div>
  );
}

/** Homepage "Our doctors" panel. Must sit inside `.hm-page`. */
export function HomeOurDoctors({ id = 'hm-odocs-title', items, title, description, onViewAll, onOpen }) {
  if (!items?.length) return null;
  return (
    <Reveal as="section" className="hm-section hm-panel hm-odocs" aria-labelledby={id}>
      <SectionHeader
        className="hm-head-inline"
        id={id}
        title={title}
        description={description}
      />
      <Rail label={title} onViewAll={onViewAll}>
        {items.map((item, index) => {
          const docId = getDoctorId(item);
          return (
            <RailItem key={docId || item.full_name}>
              <OurDoctorCard item={item} index={index} onOpen={() => onOpen(docId)} />
            </RailItem>
          );
        })}
      </Rail>
    </Reveal>
  );
}