export const addressCity = "Hà Nội";

// Địa giới cũ được dùng cho các lựa chọn mới của Gia sư 2T.
export const addressDistricts = [
  {
    name: "Quận Hà Đông (cũ)",
    wards: [
      "Biên Giang", "Đồng Mai", "Dương Nội", "Hà Cầu", "Kiến Hưng", "La Khê",
      "Mộ Lao", "Nguyễn Trãi", "Phú La", "Phú Lãm", "Phú Lương", "Phúc La",
      "Quang Trung", "Vạn Phúc", "Văn Quán", "Yên Nghĩa", "Yết Kiêu",
    ],
  },
  {
    name: "Quận Thanh Xuân (cũ)",
    wards: [
      "Hạ Đình", "Khương Đình", "Khương Mai", "Khương Trung", "Kim Giang", "Nhân Chính",
      "Phương Liệt", "Thanh Xuân Bắc", "Thanh Xuân Nam", "Thanh Xuân Trung", "Thượng Đình",
    ],
  },
].map(({ name, wards }) => ({ name, wards: wards.map((ward) => "Phường " + ward) }));
