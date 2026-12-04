function selectOptions(rows, selectedId) {
  // Một địa chỉ ngoài danh mục chỉ xuất hiện khi nó đã được lưu trên bản ghi đang sửa.
  return rows.filter((row) => row.selectable || row.id === selectedId);
}

export function createAddressPicker(districtSelect, wardSelect, {
  districtPlaceholder = 'Chọn quận',
  wardPlaceholder = 'Chọn phường',
} = {}) {
  let districts = [];
  let wards = [];

  function setWards(districtId, savedWardId = '') {
    const districtWards = districtId ? wards.filter((row) => row.district_id === districtId) : [];
    wardSelect.replaceChildren(
      new Option(districtId ? wardPlaceholder : 'Chọn quận trước', ''),
      ...selectOptions(districtWards, savedWardId).map((row) => new Option(row.name, row.id)),
    );
    wardSelect.value = savedWardId;
    wardSelect.disabled = !districtId;
  }

  function setAddress(savedDistrictId = '', savedWardId = '') {
    const districtId = savedDistrictId ?? '';
    districtSelect.replaceChildren(
      new Option(districtPlaceholder, ''),
      ...selectOptions(districts, districtId).map((row) => new Option(row.name, row.id)),
    );
    districtSelect.value = districtId;
    setWards(districtSelect.value, savedWardId ?? '');
  }

  districtSelect.addEventListener('change', () => setAddress(districtSelect.value));
  setAddress();

  return {
    setCatalogs(nextDistricts, nextWards) {
      districts = nextDistricts;
      wards = nextWards;
      setAddress(districtSelect.value, wardSelect.value);
    },
    setAddress,
  };
}
