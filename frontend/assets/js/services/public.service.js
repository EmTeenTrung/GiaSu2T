import { apiClient } from './api-client.js';
import { byId, getCatalogs, getData, result, sameId } from './data-adapters.js';

function publicTutor(tutor, catalogs) {
  const subjects = byId(catalogs.subjects);
  const districts = byId(catalogs.districts);
  const wards = byId(catalogs.wards);
  return {
    ...tutor,
    rating_avg: Number(tutor.rating_avg),
    subjects: (tutor.subjects ?? []).map((item) => subjects.get(item.subject_id)).filter(Boolean),
    district_name: districts.get(tutor.district_id)?.name ?? '',
    ward_name: wards.get(tutor.ward_id)?.name ?? '',
    service_areas: (tutor.service_areas ?? []).map((area) => ({
      ...area,
      district_name: districts.get(area.district_id)?.name ?? '',
      ward_name: wards.get(area.ward_id)?.name ?? 'Toàn quận',
    })),
  };
}

export const publicService = {
  async getCatalogs() {
    return result(await getCatalogs());
  },
  async getPublicTutors(filters = {}) {
    const [tutors, catalogs] = await Promise.all([
      apiClient.list('/tutors', { params: {
        subject_id: filters.subjectId, grade: filters.grade, mode: filters.mode, district_id: filters.districtId,
      } }),
      getCatalogs(),
    ]);
    const keyword = filters.keyword?.toLocaleLowerCase('vi');
    const maximum = filters.maxRate ? Number(filters.maxRate) * (filters.allowTenPercent ? 1.1 : 1) : null;
    const rows = tutors.map((tutor) => publicTutor(tutor, catalogs)).filter((tutor) =>
      (!keyword || [tutor.full_name, tutor.education, tutor.bio, ...tutor.subjects.map((item) => item.name)]
        .some((value) => value?.toLocaleLowerCase('vi').includes(keyword))) &&
      (!filters.wardId || sameId(tutor.ward_id, filters.wardId) || tutor.service_areas.some((area) =>
        sameId(area.ward_id, filters.wardId) || (!area.ward_id && sameId(area.district_id, filters.districtId)))) &&
      (maximum === null || Number(tutor.hourly_rate) <= maximum)
    );
    if (['rate_asc', 'price_asc'].includes(filters.sortBy)) rows.sort((a, b) => Number(a.hourly_rate) - Number(b.hourly_rate));
    if (['rate_desc', 'price_desc'].includes(filters.sortBy)) rows.sort((a, b) => Number(b.hourly_rate) - Number(a.hourly_rate));
    if (['experience_desc', 'exp_desc'].includes(filters.sortBy)) rows.sort((a, b) => b.years_experience - a.years_experience);
    return result(rows);
  },
  async getPublicTutorById(id) {
    const [tutor, catalogs, reviews] = await Promise.all([
      getData('/tutors/' + encodeURIComponent(id)), getCatalogs(), apiClient.list('/tutors/' + encodeURIComponent(id) + '/reviews'),
    ]);
    return result({ ...publicTutor(tutor, catalogs), reviews: reviews.map((row) => ({ ...row, parent_label: 'Phụ huynh' })) });
  },
  createLead({ name, phone, email, subject_id, grade, need_text }) {
    return apiClient.post('/leads', { name, phone, email: email || null, subject_id: subject_id || null, grade: grade || null, need_text });
  },
};
