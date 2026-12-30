import { contentHref } from '../site/contentLinks';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import useContentParams, { useContentEntry } from '../hooks/useContentRoute';
import { Flower2, Leaf, Pill, Salad, ShoppingBag, Stethoscope } from 'lucide-react';
import AppShell from '../components/AppShell';
import ConcernPanel from '../components/ConcernPanel';
import { HomeOurDoctors, HomeProductPanels } from '../components/HomeSections';
import { HomeDoctorsSkeleton, HomeProductsSkeleton } from '../components/skeletons';
import OurDoctorCard from '../components/OurDoctorCard';
import YogaCard from '../components/yoga/YogaCard';
import PageHeader from '../components/PageHeader';
import ProductCard from '../components/ProductCard';
import dietCoverImg from '/images/login/14.webp';
import {
  mapDietPlanForHome,
  mapProductCategory,
  normalizeApiList,
  parseHealthSymptoms,
} from '../home/catalog';
import { getDoctors } from '../services/consultService';
import { getDietPlans } from '../services/dietService';
import {
  getHealthCategories,
  getHealthDiseases,
  getUserHealthCategories,
} from '../services/productService';
import { getYogaSession } from '../services/yogaService';
import { getDoctorId, listDoctors } from '../consult/doctors';
import { normalizeDietPlanList } from '../diet/utils';
import {
  buildConcernFilter,
  buildServiceFilter,
  CONCERN_RAIL_SIZE,
  concernCatalogPath,
  concernDoctorsPath,
  resolveConcernServices,
} from '../home/concernCatalog';
import useCategoryProducts from '../hooks/useCategoryProducts';
import useDashboardCategories from '../hooks/useDashboardCategories';
import useOurDoctors from '../hooks/useOurDoctors';
import {
  itemMatchesHealthConcern,
  normalizeYogaSessionList,
} from '../yoga/utils';
import {
  Button,
  Chip,
  MediaCard,
  Rail,
  RailItem,
  SearchField,
  searchSuggestions,
  SectionHold,
} from '../components/ui';
import { CONCERN_COPY as C } from '../content/concern';
import { CONSULT_COPY as T } from '../content/consult';
import { concernSectionTitles } from '../content/sectionTitles';
import '../design/pages/consult.css';
import '../design/pages/concern.css';
import '../design/product-card-home.css';

const PREVIEW = 6;
const NO_ITEMS = [];

/** Same card + rail sizing as the homepage "Our doctors" section. */
function DoctorRail({ items, label, onOpen }) {
  return (
    <div className="hm-odocs">
      <Rail label={label} controls>
        {(Array.isArray(items) ? items : []).filter(Boolean).map((item, index) => {
          const id = getDoctorId(item);
          return (
            <RailItem key={id || item.full_name}>
              <OurDoctorCard item={item} index={index} onOpen={() => onOpen(id)} />
            </RailItem>
          );
        })}
      </Rail>
    </div>
  );
}

function ProductRail({ items, label }) {
  return (
    <Rail label={label} controls>
      {(Array.isArray(items) ? items : []).filter(Boolean).map((item) => (
        <RailItem key={item.variant_id || item.id} size="product">
          <ProductCard item={item} />
        </RailItem>
      ))}
    </Rail>
  );
}

export default function CategoryDoctor() {
  const navigate = useNavigate();
  const location = useLocation();
  const { categoryId } = useContentParams();
  const [params] = useSearchParams();
  const concernId = String(categoryId || params.get('category') || '').trim();
  const concernEntry = useContentEntry();
  const categoryName =
    params.get('name') || location.state?.categoryName || concernEntry?.name || T.concernFallback;
  const categoryDesc =
    params.get('desc') || location.state?.categoryDesc || concernEntry?.description || '';
  const categorySubscription =
    params.get('subscription') || location.state?.categorySubscription || '';

  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [selectedDiseaseId, setSelectedDiseaseId] = useState(null);
  const [diseases, setDiseases] = useState([]);
  const [diseasesLoading, setDiseasesLoading] = useState(false);
  const [concernSymptoms, setConcernSymptoms] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [doctorsLoading, setDoctorsLoading] = useState(true);
  const [dietPlans, setDietPlans] = useState([]);
  const [yogaSessions, setYogaSessions] = useState([]);
  const [yogaLoading, setYogaLoading] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search.trim()), 400);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setSelectedDiseaseId(null);
    setConcernSymptoms([]);
  }, [concernId]);

  // Concern-level symptoms from user/health-categories/ (includes Super Admin assignments).
  useEffect(() => {
    if (!concernId) return undefined;
    let alive = true;
    const matchConcern = (item) =>
      String(item?.id ?? item?.health_category_id ?? item?.category_id ?? '') === String(concernId);

    (async () => {
      try {
        const userRes = await getUserHealthCategories();
        if (!alive) return;
        const fromUser = normalizeApiList(userRes).find(matchConcern);
        if (fromUser) {
          const mapped = mapProductCategory(fromUser);
          setConcernSymptoms(
            parseHealthSymptoms(
              fromUser?.symptoms ??
                fromUser?.symptom_list ??
                fromUser?.common_symptoms ??
                mapped.symptoms,
            ),
          );
          return;
        }
        const fallback = await getHealthCategories();
        if (!alive || fallback?.success === false) return;
        const found = normalizeApiList(fallback).find(matchConcern);
        if (found) setConcernSymptoms(parseHealthSymptoms(found?.symptoms ?? found?.symptom_list));
      } catch {
        if (alive) setConcernSymptoms([]);
      }
    })();

    return () => {
      alive = false;
    };
  }, [concernId]);

  // Diseases for this concern — prefer user/health-diseases/ (symptoms included).
  useEffect(() => {
    if (!concernId) {
      setDiseases([]);
      return undefined;
    }
    let alive = true;
    (async () => {
      setDiseasesLoading(true);
      const parent = String(concernId);
      const mapScoped = (raw) =>
        raw
          .filter((item) => {
            const id = String(
              item?.id ?? item?.health_disease_id ?? item?.health_category_id ?? '',
            );
            if (!id || id === parent) return false;
            const itemParent =
              item?.parent_id != null
                ? String(item.parent_id)
                : item?.health_category_id != null
                  ? String(item.health_category_id)
                  : '';
            return itemParent ? itemParent === parent : true;
          })
          .map(mapProductCategory)
          .filter((item) => item.id);

      try {
        const diseaseRes = await getHealthDiseases({ health_category_id: concernId });
        if (!alive) return;
        let list = mapScoped(normalizeApiList(diseaseRes));
        if (!list.length) {
          const res = await getHealthCategories({ id: concernId });
          if (!alive) return;
          list = mapScoped(normalizeApiList(res));
        }
        setDiseases(list);
      } catch {
        if (!alive) return;
        try {
          const res = await getHealthCategories({ id: concernId });
          if (!alive) return;
          setDiseases(mapScoped(normalizeApiList(res)));
        } catch {
          if (alive) setDiseases([]);
        }
      } finally {
        if (alive) setDiseasesLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [concernId]);

  const selectedDisease = useMemo(
    () => diseases.find((item) => String(item.id) === String(selectedDiseaseId)) || null,
    [diseases, selectedDiseaseId],
  );
  const selectedDiseaseName = selectedDisease?.name;

  // Selected disease → only that disease's assigned symptoms; All → concern symptoms.
  const visibleSymptoms = useMemo(() => {
    if (selectedDiseaseId) {
      return Array.isArray(selectedDisease?.symptoms) ? selectedDisease.symptoms : [];
    }
    return concernSymptoms;
  }, [selectedDiseaseId, selectedDisease, concernSymptoms]);

  const concernMatch = useMemo(
    () => ({
      healthCategoryId: concernId || null,
      healthDiseaseId: selectedDiseaseId,
      categoryName: categoryName || null,
      diseaseName: selectedDiseaseName || null,
      strict: Boolean(concernId),
    }),
    [concernId, selectedDiseaseId, categoryName, selectedDiseaseName],
  );

  const filterByConcern = useCallback(
    (list) => (Array.isArray(list) ? list : []).filter((item) => itemMatchesHealthConcern(item, concernMatch)),
    [concernMatch],
  );

  const diseaseIdSet = useMemo(
    () => new Set(diseases.map((item) => String(item.id)).filter(Boolean)),
    [diseases],
  );

  const apiFilters = useMemo(() => {
    const base = { page_size: 50 };
    if (debounced) base.search = debounced;
    if (selectedDiseaseId) base.health_disease_id = selectedDiseaseId;
    else if (concernId) base.health_category_id = concernId;
    return base;
  }, [concernId, selectedDiseaseId, debounced]);

  useEffect(() => {
    let alive = true;
    (async () => {
      setDoctorsLoading(true);
      const res = await getDoctors(apiFilters);
      if (!alive) return;
      const raw = listDoctors(res);
      const next = !concernId
        ? raw
        : raw.filter((doctor) => {
            if (filterByConcern([doctor]).length > 0) return true;
            if (selectedDiseaseId) return false;
            const docDiseases = doctor?.health_diseases;
            if (!Array.isArray(docDiseases)) return false;
            return docDiseases.some((entry) => diseaseIdSet.has(String(entry?.id ?? entry)));
          });
      setDoctors(next);
      setDoctorsLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [apiFilters, concernId, selectedDiseaseId, filterByConcern, diseaseIdSet]);

  // Health concern -> service categories (Doctor / Products / Medicine) from the dashboard API.
  const { categories: serviceCategories, loading: servicesLoading } = useDashboardCategories();
  const services = useMemo(() => resolveConcernServices(serviceCategories), [serviceCategories]);
  const productsServiceId = services.products.id;
  const medicineServiceId = services.medicine.id;

  // Suggested = linked to this concern: health_category_id (+ health_disease_id) AND service_category_id.
  const suggestedProductFilter = useMemo(
    () => ({
      ...buildConcernFilter({ concernId, diseaseId: selectedDiseaseId, serviceId: productsServiceId }),
      ...(debounced ? { search: debounced } : {}),
    }),
    [concernId, selectedDiseaseId, productsServiceId, debounced],
  );
  const suggestedMedicineFilter = useMemo(
    () => ({
      ...buildConcernFilter({ concernId, diseaseId: selectedDiseaseId, serviceId: medicineServiceId }),
      ...(debounced ? { search: debounced } : {}),
    }),
    [concernId, selectedDiseaseId, medicineServiceId, debounced],
  );
  // General = every item of that service category, whatever the concern.
  const ourProductFilter = useMemo(
    () => ({
      ...buildServiceFilter(productsServiceId),
      ...(debounced ? { search: debounced } : {}),
    }),
    [productsServiceId, debounced],
  );
  const ourMedicineFilter = useMemo(
    () => ({
      ...buildServiceFilter(medicineServiceId),
      ...(debounced ? { search: debounced } : {}),
    }),
    [medicineServiceId, debounced],
  );

  const railOptions = (enabled) => ({ enabled, pageSize: CONCERN_RAIL_SIZE });
  const suggestedProductsOn = Boolean(concernId && productsServiceId);
  const suggestedMedicinesOn = Boolean(concernId && medicineServiceId);
  const suggestedProductsQuery = useCategoryProducts(
    suggestedProductFilter,
    NO_ITEMS,
    railOptions(suggestedProductsOn),
  );
  const suggestedMedicinesQuery = useCategoryProducts(
    suggestedMedicineFilter,
    NO_ITEMS,
    railOptions(suggestedMedicinesOn),
  );
  const ourProductsQuery = useCategoryProducts(ourProductFilter, NO_ITEMS, railOptions(Boolean(productsServiceId)));
  const ourMedicinesQuery = useCategoryProducts(ourMedicineFilter, NO_ITEMS, railOptions(Boolean(medicineServiceId)));
  const { doctors: ourDoctors, loading: ourDoctorsLoading } = useOurDoctors(CONCERN_RAIL_SIZE);

  // useCategoryProducts reports loading while disabled; a service the API does not expose is simply empty.
  const stillLoading = (enabled, query) => servicesLoading || (enabled && query.loading);
  const suggestedProductsLoading = stillLoading(suggestedProductsOn, suggestedProductsQuery);
  const suggestedMedicinesLoading = stillLoading(suggestedMedicinesOn, suggestedMedicinesQuery);
  const ourProductsLoading = stillLoading(Boolean(productsServiceId), ourProductsQuery);
  const ourMedicinesLoading = stillLoading(Boolean(medicineServiceId), ourMedicinesQuery);

  const suggestedProducts = suggestedProductsOn ? suggestedProductsQuery.products : NO_ITEMS;
  const suggestedMedicines = suggestedMedicinesOn ? suggestedMedicinesQuery.products : NO_ITEMS;
  const ourProducts = productsServiceId ? ourProductsQuery.products : NO_ITEMS;
  const ourMedicines = medicineServiceId ? ourMedicinesQuery.products : NO_ITEMS;

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!concernId && !debounced) {
        setDietPlans([]);
        return;
      }
      const res = await getDietPlans({
        type: 'all',
        page: 1,
        page_size: 24,
        ...(selectedDiseaseId
          ? { health_disease_id: selectedDiseaseId }
          : concernId
            ? { health_category_id: concernId }
            : {}),
        ...(debounced ? { search: debounced } : {}),
      });
      if (!alive) return;
      setDietPlans(
        filterByConcern(normalizeDietPlanList(res))
          .map(mapDietPlanForHome)
          .filter((item) => item.id)
          .slice(0, PREVIEW),
      );
    })();
    return () => {
      alive = false;
    };
  }, [concernId, selectedDiseaseId, debounced, filterByConcern]);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!concernId && !debounced) {
        setYogaSessions([]);
        return;
      }
      setYogaLoading(true);
      const res = await getYogaSession({
        ...(selectedDiseaseId
          ? { health_disease_id: selectedDiseaseId }
          : concernId
            ? { health_category_id: concernId }
            : {}),
        ...(debounced ? { search: debounced } : {}),
      });
      if (!alive) return;
      setYogaSessions(filterByConcern(normalizeYogaSessionList(res)).slice(0, PREVIEW));
      setYogaLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [concernId, selectedDiseaseId, debounced, filterByConcern]);

  const catalogQuery = [
    concernId ? `category=${encodeURIComponent(concernId)}` : '',
    selectedDiseaseId ? `disease=${encodeURIComponent(selectedDiseaseId)}` : '',
    `name=${encodeURIComponent(selectedDiseaseName || categoryName)}`,
  ]
    .filter(Boolean)
    .join('&');

  const scopeName = selectedDiseaseName || categoryName || T.related;
  const concernTitles = useMemo(
    () =>
      concernSectionTitles({
        categoryName,
        diseaseName: selectedDiseaseName,
      }),
    [categoryName, selectedDiseaseName],
  );
  const emptyText = (linked) => (debounced ? C.noMatches : linked);
  const emptyTitle = (linked) => (debounced ? C.noMatchesTitle : linked);
  const openDoctor = (id) => navigate(id ? contentHref('doctor', id) : '/consult/doctors');
  const cta = (label, to, variant = 'primary') => (
    <Button variant={variant} size="sm" onClick={() => navigate(to)}>
      {label}
    </Button>
  );
  const ctaPair = (browseLabel, browseTo) => (
    <>
      {cta(C.ctaConsult, '/consult/doctors')}
      {cta(browseLabel, browseTo, 'ghost')}
    </>
  );

  // Suggested vs Our: if a Suggested rail has items (or is still loading), hide the matching Our rail.
  // "Top Doctors for You" with data => never show "Our Doctors".
  const hasTopDoctors = doctorsLoading || doctors.length > 0;
  const suggestedEmpty = {
    doctors: !hasTopDoctors,
    products: !suggestedProductsLoading && suggestedProducts.length === 0,
    medicines: !suggestedMedicinesLoading && suggestedMedicines.length === 0,
  };
  const suggestedPanels = {
    doctors: (
            <ConcernPanel
              id="cn-suggested-doctors"
              eyebrow={services.consult.name}
              title={concernTitles.doctors}
              description={C.suggestedDoctorsText(scopeName)}
              loading={doctorsLoading}
              loadingVariant="doctors"
              empty={doctors.length === 0}
              emptyIcon={<Stethoscope size={24} />}
              emptyTitle={emptyTitle(C.noSuggestedDoctorsTitle(scopeName))}
              emptyText={emptyText(C.noSuggestedDoctors(scopeName))}
              emptyAction={cta(C.ctaBrowseDoctors, '/consult/doctors')}
              onViewAll={() =>
                navigate(
                  concernDoctorsPath({
                    concernId,
                    diseaseId: selectedDiseaseId,
                    name: selectedDiseaseName || categoryName,
                  }),
                )
              }
            >
              <DoctorRail items={doctors} label={concernTitles.doctors} onOpen={openDoctor} />
            </ConcernPanel>
    ),
    products: (
      <ConcernPanel
        id="cn-suggested-products"
        eyebrow={services.products.name}
        title={concernTitles.products}
        description={C.suggestedProductsText(scopeName)}
        loading={suggestedProductsLoading}
        empty={suggestedProducts.length === 0}
        emptyIcon={<ShoppingBag size={24} />}
        emptyTitle={emptyTitle(C.noSuggestedProductsTitle(scopeName))}
        emptyText={emptyText(C.noSuggestedProducts(scopeName))}
        emptyAction={ctaPair(C.ctaBrowseProducts, '/products')}
        onViewAll={() =>
          navigate(concernCatalogPath({ concernId, serviceId: productsServiceId, name: categoryName }))
        }
      >
        <ProductRail items={suggestedProducts} label={concernTitles.products} />
      </ConcernPanel>
    ),
    medicines: (
      <ConcernPanel
        id="cn-suggested-medicines"
        eyebrow={services.medicine.name}
        title={concernTitles.medicines}
        description={C.suggestedMedicinesText(scopeName)}
        loading={suggestedMedicinesLoading}
        empty={suggestedMedicines.length === 0}
        emptyIcon={<Pill size={24} />}
        emptyTitle={emptyTitle(C.noSuggestedMedicinesTitle(scopeName))}
        emptyText={emptyText(C.noSuggestedMedicines(scopeName))}
        emptyAction={ctaPair(C.ctaBrowseMedicines, '/medicines')}
        onViewAll={() =>
          navigate(concernCatalogPath({ concernId, serviceId: medicineServiceId, name: categoryName }))
        }
      >
        <ProductRail items={suggestedMedicines} label={concernTitles.medicines} />
      </ConcernPanel>
    ),  };
  const groupSuggested = (wantEmpty) => {
    const keys = ['doctors', 'products', 'medicines'].filter((k) => suggestedEmpty[k] === wantEmpty);
    const out = [];
    if (keys.includes('doctors')) out.push('doctors');
    const pair = keys.filter((k) => k !== 'doctors');
    if (pair.length) out.push(pair.join('+'));
    return out;
  };
  // Only non-empty Suggested rails; empty ones are replaced by Our* sections below.
  const suggestedFirst = groupSuggested(false);
  const suggestedBlocks = {};
  for (const key of suggestedFirst) {
    const parts = key.split('+');
    suggestedBlocks[key] =
      parts.length > 1 ? (
        <div key={key} className="cn-pair">
          {parts.map((p) => <Fragment key={p}>{suggestedPanels[p]}</Fragment>)}
        </div>
      ) : (
        <Fragment key={key}>{suggestedPanels[key]}</Fragment>
      );
  }

  return (    <AppShell tab="consult">
      <div className="cs-page cs-concern">
        <PageHeader
          title={categoryName}
          subtitle={C.subtitle}
          eyebrow={T.concernsEyebrow}
          actions={
            <SearchField
              value={search}
              onChange={setSearch}
              onSubmit={(value) => setDebounced(String(value || '').trim())}
              placeholder={C.searchPlaceholder}
              suggestions={searchSuggestions(diseases)}
            />
          }
        />

        {categoryDesc || categorySubscription || visibleSymptoms.length > 0 ? (
          <div className="cs-about">
            <span className="cs-about__icon" aria-hidden>
              <Leaf size={20} />
            </span>
            <div>
              {categoryDesc ? <p>{categoryDesc}</p> : null}
              {categorySubscription ? <small>{categorySubscription}</small> : null}
              {visibleSymptoms.length > 0 ? (
                <div className="cs-symptoms" aria-label="Symptoms">
                  <p className="cs-symptoms__label">
                    {selectedDiseaseName ? `${selectedDiseaseName} symptoms` : 'Common symptoms'}
                  </p>
                  <ul className="cs-symptoms__list">
                    {visibleSymptoms.map((symptom) => (
                      <li key={symptom}>{symptom}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {concernId && (diseasesLoading || diseases.length > 0) ? (
          <section className="cs-conditions" aria-labelledby="cs-conditions-title">
            <h2 id="cs-conditions-title" className="cs-conditions__title">
              {T.conditions}
            </h2>
            {diseasesLoading && diseases.length === 0 ? (
              <SectionHold label={T.conditions} minHeight={88} variant="chips" />
            ) : (
              <div className="cs-chip-row">
                <Chip selected={!selectedDiseaseId} onClick={() => setSelectedDiseaseId(null)}>
                  {T.allConditions}
                </Chip>
                {diseases.map((item) => (
                  <Chip
                    key={item.id}
                    selected={String(selectedDiseaseId) === String(item.id)}
                    onClick={() => setSelectedDiseaseId(item.id)}
                    icon={item.image_url ? <img src={item.image_url} alt="" className="cs-chip-img" /> : null}
                  >
                    {item.name}
                  </Chip>
                ))}
              </div>
            )}
          </section>
        ) : null}

        <div className="cn-stack">
          {suggestedFirst.map((key) => suggestedBlocks[key])}

          {/* Our Doctors only when Top Doctors for You is empty; same for products/medicines. */}
          <div className="hm-page cn-home">
            {!hasTopDoctors ? (
              <>
                {ourDoctorsLoading ? <HomeDoctorsSkeleton label={`Loading ${concernTitles.doctors}`} /> : null}
                <HomeOurDoctors
                  id="cn-our-doctors"
                  items={ourDoctors}
                  title={concernTitles.doctors}
                  description={C.ourDoctorsText}
                  onViewAll={() => navigate('/consult/doctors')}
                  onOpen={openDoctor}
                />
              </>
            ) : null}
            {suggestedEmpty.products || suggestedEmpty.medicines ? (
              <>
                {(suggestedEmpty.medicines && ourMedicinesLoading) ||
                (suggestedEmpty.products && ourProductsLoading) ? (
                  <HomeProductsSkeleton label={`Loading ${concernTitles.products}`} />
                ) : null}
                <HomeProductPanels
                  idPrefix="cn-our"
                  panels={[
                    suggestedEmpty.medicines
                      ? {
                          key: 'medicines',
                          title: concernTitles.medicines,
                          description: C.ourMedicinesText,
                          items: ourMedicines,
                          onViewAll: () => navigate('/medicines'),
                        }
                      : null,
                    suggestedEmpty.products
                      ? {
                          key: 'products',
                          title: concernTitles.products,
                          description: C.ourProductsText,
                          items: ourProducts,
                          onViewAll: () => navigate('/products'),
                        }
                      : null,
                  ].filter(Boolean)}
                />
              </>
            ) : null}
          </div>

          {dietPlans.length > 0 ? (
            <ConcernPanel
              id="cs-cd-diet"
              title={concernTitles.diet}
              loading={false}
              onViewAll={() => navigate(`/diet?view=all&${catalogQuery}`)}
            >
              <Rail label={concernTitles.diet}>
                {dietPlans.map((item) => (
                  <RailItem key={item.id} size="wide">
                    <MediaCard
                      image={item.thumbnail_url || dietCoverImg}
                      title={item.title}
                      fallbackIcon={Salad}
                      onClick={() => navigate(contentHref('diet', item.id), { state: { item } })}
                    />
                  </RailItem>
                ))}
              </Rail>
            </ConcernPanel>
          ) : null}

          {yogaLoading || yogaSessions.length > 0 ? (
            <ConcernPanel
              id="cs-cd-yoga"
              title={concernTitles.yoga}
              loading={yogaLoading && yogaSessions.length === 0}
              onViewAll={() => navigate(`/yoga?${catalogQuery}`)}
            >
              <Rail label={concernTitles.yoga} controls className="yc-rail">
                {yogaSessions.map((item) => (
                  <RailItem key={item.id}>
                    <YogaCard
                      item={item}
                      onOpen={() => navigate(contentHref('yoga', item.id), { state: { item } })}
                    />
                  </RailItem>
                ))}
              </Rail>
            </ConcernPanel>
          ) : null}

          {/* Empty suggested panels are replaced by Our* sections above — do not re-show empty states. */}
        </div>

      </div>
    </AppShell>
  );
}
