import { useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Leaf, LockKeyhole, ShieldCheck } from 'lucide-react';
import logoImg from '/greenlogo.png';
import { Images } from '../common/images';
import { COPY } from '../content/copy';
import useLoggedIn from '../hooks/useLoggedIn';
import { navigateToLogin } from '../services/guestAuth';
import {
  APP_STORE_BADGE,
  APP_STORE_URL,
  COPYRIGHT_LINE,
  PLAY_STORE_BADGE,
  PLAY_STORE_URL,
  SUPPORT_EMAIL,
  SUPPORT_EMAIL_HREF,
  SUPPORT_PHONE_DISPLAY,
  SUPPORT_PHONE_TEL,
} from '../site/support';
import { isFeatureComingSoon, openComingSoonModal } from '../launch/comingSoonMode';
import { FOOTER_COLUMNS, FOOTER_LEGAL } from '../site/nav';
import { useDietPlansAvailable } from '../diet/dietAvailability';
import { useYogaSessionsAvailable } from '../yoga/yogaAvailability';
const TRUST_ICONS = {
  doctors: BadgeCheck,
  secure: LockKeyhole,
  authentic: Leaf,
  private: ShieldCheck,
};

/** Open without login. Everything else still shows, but click asks to log in. */
const PUBLIC_FOOTER_LINKS = new Set([
  '/about',
  '/contact',
  '/terms',
  '/',
  '/home',
  '/consult',
  '/consult/doctors',
  '/assessment-prakriti',
  '/patient-faq',
  '/profile/faq',
  '/profile/privacy',
  '/profile/help-center',
  '/profile/legal-policies',
  '/policy-detail',
  '/policies',
  // Public browse / detail sections (account actions inside them still ask for login).
  '/products',
  '/medicines',
  '/yoga',
  '/diet',
  '/packages',
  '/search',
  '/panchakarma',
  '/mentor',
]);

/** Footer links may carry a query (e.g. Featured Brands); match on the path only. */
const isPublicFooterLink = (to) => {
  if (typeof to !== 'string' || !to) return false;
  if (PUBLIC_FOOTER_LINKS.has(to)) return true;
  const pathname = to.split(/[?#]/)[0];
  return [...PUBLIC_FOOTER_LINKS].some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
};

export default function SiteFooter() {
  const loggedIn = useLoggedIn();
  const footerRef = useRef(null);
  const dietPlans = useDietPlansAvailable();
  const showDiet = dietPlans.ready && dietPlans.available;
  const yogaSessions = useYogaSessionsAvailable();
  const showYoga = yogaSessions.ready && yogaSessions.available;

  const onFooterLinkClick = (event, item) => {
    if (item?.feature && isFeatureComingSoon(item.feature)) {
      event.preventDefault();
      openComingSoonModal();
      return;
    }
    const to = typeof item === 'string' ? item : item?.to;
    if (loggedIn || isPublicFooterLink(to)) return;
    event.preventDefault();
    navigateToLogin('Please login to continue', to);
  };

  // The emblem and wordmark stay in normal flow under the links. Pinning them
  // over the columns covered headings and the download row as the grid reflowed.
  useLayoutEffect(() => {
    const footer = footerRef.current;
    if (!footer) return undefined;
    const inner = footer.querySelector('.site-footer-inner');
    footer.classList.remove('is-mark-pinned');
    if (inner) inner.style.paddingBottom = '';
    footer.style.removeProperty('--mark-top');
  }, [loggedIn]);

  return (
    <footer className="site-footer" ref={footerRef}>
      <ul className="site-footer-trust" aria-label="Why Ayurmuni">
        {COPY.trust.map((item) => {
          const Icon = TRUST_ICONS[item.id];
          return (
            <li key={item.id}>
              <Icon size={22} aria-hidden />
              <div>
                <strong>{item.title}</strong>
                <span>{item.text}</span>
              </div>
            </li>
          );
        })}
      </ul>


      <div className="site-footer-inner">
        <div className="site-footer-brand">
          <img src={logoImg} alt="Ayurmuni" width="208" height="52" loading="lazy" />
          <p className="site-footer-tagline">{COPY.brandTagline}</p>
          <p>{COPY.brandMission}</p>
          <div className="site-footer-app-store-links">
            <ul className='site-footer-app-store-links-list'>
              {/* <li>
                <a href="https://www.facebook.com/ayurmuni" target="_blank" rel="noopener noreferrer"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M18 2H15C13.6739 2 13 2.67392 13 4V7H11V4C11 2.67392 10.3261 2 9 2H6C4.34315 2 3 3.34315 3 5V19C3 20.6569 4.34315 22 6 22H18C19.6569 22 21 20.6569 21 19V5C21 3.34315 19.6569 2 18 2Z" fill="currentColor"/></svg></a>
              </li> */}
              <li>
                <a href="https://www.instagram.com/ayurmuniofficial?igsh=NjZ1MHJ0cXVvNndo" target="_blank" rel="noopener noreferrer"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-instagram h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true"><rect width="20" height="20" x="2" y="2" rx="5" ry="5"></rect><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"></line></svg></a>
              </li>
              <li>
                <a href="https://www.linkedin.com/company/ayurmuni" target="_blank" rel="noopener noreferrer"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-linkedin h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true"><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"></path><rect width="4" height="12" x="2" y="9"></rect><circle cx="4" cy="4" r="2"></circle></svg></a>
              </li>
              {/* <li>
                <a href="https://www.twitter.com/ayurmuni" target="_blank" rel="noopener noreferrer">Twitter</a>
              </li>
              <li>
                <a href="https://www.youtube.com/channel/UC_x-mryoa1Gqygz36q3_Brw" target="_blank" rel="noopener noreferrer">YouTube</a>
              </li> */}
            </ul>
          </div>
        </div>
        {FOOTER_COLUMNS.map((column) => (
          <nav key={column.title} className="site-footer-col" aria-label={column.title}>
            <h2>{column.title}</h2>
            <ul>
              {column.links.filter((item) => (item.feature !== 'diet' || showDiet) && (item.feature !== 'yoga' || showYoga)).map((item) => (
                <li key={item.to}>
                  <Link to={item.to} onClick={(event) => onFooterLinkClick(event, item)}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
        <div className="site-footer-app-store">
          <h2>Get the Ayurmuni app</h2>
          <div className="site-footer-app-store-badges">
            <a href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer">
              <img src={PLAY_STORE_BADGE} alt="Get it on Google Play" />
            </a>
            <a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer">
              <img src={APP_STORE_BADGE} alt="Get it on the App Store" />
            </a>
          </div>
        </div>
      </div>


      {/* Original footer mark, now a background layer (adds no height). */}
      <div className="site-footer-mark" aria-hidden="true">
        <img alt="" src={Images.FinalLogo} />
        <span>AYURMUNI</span>
      </div>

      <div className="site-footer-bar site-footer-bar-legal">
        <div className="site-footer-legal">
          <div className="site-footer-legal-meta">
            <span>{COPYRIGHT_LINE()}</span>
            <div className="site-footer-legal-contact">
              <a href={SUPPORT_PHONE_TEL}>{SUPPORT_PHONE_DISPLAY}</a>
              <a href={SUPPORT_EMAIL_HREF}>{SUPPORT_EMAIL}</a>
            </div>
          </div>
          <nav aria-label="Legal">
            {FOOTER_LEGAL.map((item) => (
              <Link
                key={item.id || item.to}
                to={item.to}
                state={item.state}
                onClick={(event) => onFooterLinkClick(event, item.to)}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>

      </div>
    </footer>
  );
}
