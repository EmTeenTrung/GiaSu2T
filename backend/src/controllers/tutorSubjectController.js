import tutorSubjectModel from "../models/tutorSubjectModel.js";

// GET /api/tutors/:id/subjects
const getTutorSubjects = async (req, res) => {
  try {
    const tutorId = Number(req.params.id);

    if (!Number.isInteger(tutorId) || tutorId <= 0) {
      return res.status(400).json({
        message: "ID gia sư không hợp lệ",
      });
    }

    const result = await tutorSubjectModel.getSubjectsByTutorId(tutorId);

    if (!result.tutorFound) {
      return res.status(404).json({
        message: "Không tìm thấy gia sư",
      });
    }

    return res.status(200).json({
      message: "Lấy danh sách môn học của gia sư thành công",
      total: result.subjects.length,
      data: result.subjects,
    });
  } catch (error) {
    console.error("Lỗi lấy môn học của gia sư:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// PUT /api/tutors/:id/subjects
const updateTutorSubjects = async (req, res) => {
  try {
    const tutorId = Number(req.params.id);

    if (!Number.isInteger(tutorId) || tutorId <= 0) {
      return res.status(400).json({
        message: "ID gia sư không hợp lệ",
      });
    }

    const { subjects } = req.body;

    if (!Array.isArray(subjects)) {
      return res.status(400).json({
        message: "subjects phải là một mảng",
      });
    }

    const normalizedSubjects = [];
    const seenIds = new Set();

    for (const item of subjects) {
      if (!item || typeof item !== "object") {
        return res.status(400).json({
          message: "Phần tử trong subjects không hợp lệ",
        });
      }

      const subjectId = Number(item.subjectId);
      if (!Number.isInteger(subjectId) || subjectId <= 0) {
        return res.status(400).json({
          message: "subjectId phải là số nguyên dương hợp lệ",
        });
      }

      if (seenIds.has(subjectId)) {
        return res.status(400).json({
          message: `subjectId ${subjectId} bị trùng lặp trong danh sách`,
        });
      }
      seenIds.add(subjectId);

      const proficiencyLevel =
        item.proficiencyLevel !== undefined && item.proficiencyLevel !== null
          ? String(item.proficiencyLevel).trim()
          : null;

      normalizedSubjects.push({
        subjectId,
        proficiencyLevel: proficiencyLevel || null,
      });
    }

    const result = await tutorSubjectModel.replaceTutorSubjects(
      tutorId,
      normalizedSubjects,
    );

    if (result.status === "TUTOR_NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy gia sư",
      });
    }

    if (result.status === "SUBJECT_NOT_FOUND") {
      return res.status(400).json({
        message: "Một hoặc nhiều subjectId không tồn tại hoặc không hoạt động",
      });
    }

    return res.status(200).json({
      message: "Cập nhật danh sách môn học của gia sư thành công",
      total: result.data.length,
      data: result.data,
    });
  } catch (error) {
    console.error("Lỗi cập nhật môn học của gia sư:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// DELETE /api/tutors/:id/subjects/:subjectId
const deleteTutorSubject = async (req, res) => {
  try {
    const tutorId = Number(req.params.id);
    const subjectId = Number(req.params.subjectId);

    if (!Number.isInteger(tutorId) || tutorId <= 0) {
      return res.status(400).json({
        message: "ID gia sư không hợp lệ",
      });
    }

    if (!Number.isInteger(subjectId) || subjectId <= 0) {
      return res.status(400).json({
        message: "ID môn học không hợp lệ",
      });
    }

    const result = await tutorSubjectModel.removeTutorSubject(
      tutorId,
      subjectId,
    );

    if (result.status === "TUTOR_NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy gia sư",
      });
    }

    if (result.status === "NOT_ASSIGNED") {
      return res.status(404).json({
        message: "Môn học này chưa được gán cho gia sư",
      });
    }

    return res.status(200).json({
      message: "Xóa môn học khỏi gia sư thành công",
    });
  } catch (error) {
    console.error("Lỗi xóa môn học khỏi gia sư:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

export { getTutorSubjects, updateTutorSubjects, deleteTutorSubject };

export default {
  getTutorSubjects,
  updateTutorSubjects,
  deleteTutorSubject,
};
