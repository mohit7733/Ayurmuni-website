import { listDoctors } from './doctors';

export const GENERAL_CONSULTATION_PATH = '/consult/general-consultation';

const isTrueFlag = (value) => value === true || value === 'true' || value === 1 || value === '1';

export const isGeneralConsultationDoctor = (item) =>
  Boolean(
    item &&
      (isTrueFlag(item.is_general_consultation) ||
        isTrueFlag(item.doctor?.is_general_consultation) ||
        isTrueFlag(item.doctor_details?.is_general_consultation)),
  );

const isDoctorAvailable = (item) => {
  if (item.has_availability === true || item.is_available === true) return true;
  if (Number(item.available_slots_count) > 0) return true;
  const raw = String(item.availability_status || item.availability || '')
    .trim()
    .toLowerCase();
  return raw === 'available' || raw === 'online';
};

/** Same selection and ordering as the app's general consultation screens. */
export const selectGeneralConsultationDoctors = (response) => {
  const list = listDoctors(response).filter((item) => item && typeof item === 'object');
  const sorted = [...list].sort((a, b) => {
    const rankA = isDoctorAvailable(a) ? 0 : 1;
    const rankB = isDoctorAvailable(b) ? 0 : 1;
    if (rankA !== rankB) return rankA - rankB;
    return (Number(b.available_slots_count) || 0) - (Number(a.available_slots_count) || 0);
  });
  const hasFlag = sorted.some(
    (item) =>
      item.is_general_consultation !== undefined ||
      item.doctor?.is_general_consultation !== undefined ||
      item.doctor_details?.is_general_consultation !== undefined,
  );
  return hasFlag ? sorted.filter(isGeneralConsultationDoctor) : sorted;
};
