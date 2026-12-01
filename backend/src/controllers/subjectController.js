import subjectModel from "../models/subjectModel.js";

const listSubjects = async (req, res) => {
  try {
    const subjects = await subjectModel.getActiveSubjects();
    return res.status(200).json({
      message: "Lấy danh sách môn học thành công",
      total: subjects.length,
      data: subjects,
    });
  } catch (error) {
    console.error("List subjects error:", error);
    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

const addSubject = async (req, res) => {
  try {
    const { subjectName, description } = req.body;
    if (!subjectName || !String(subjectName).trim()) {
      return res.status(400).json({
        message: "Vui lòng nhập tên môn học",
      });
    }

    const subjectId = await subjectModel.createSubject({
      subjectName: String(subjectName).trim(),
      description: description ? String(description).trim() : null,
    });

    return res.status(201).json({
      message: "Thêm môn học thành công",
      data: {
        subjectId,
        subjectName: String(subjectName).trim(),
      },
    });
  } catch (error) {
    console.error("Create subject error:", error);
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        message: "Môn học đã tồn tại",
      });
    }
    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

export { listSubjects, addSubject };
