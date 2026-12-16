
const jwt = require("jsonwebtoken");

function requireAuth(req, res, next) {
  const header = req.headers.authorization;

  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      message: "Silakan login terlebih dahulu."
    });
  }

  const token = header.substring(7);

  try {
    if (!process.env.JWT_SECRET) {
      return res.status(503).json({
        success: false,
        message: "Keamanan server belum dikonfigurasi."
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = { id: decoded.userId };

    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: "Sesi login tidak valid atau sudah berakhir."
    });
  }
}

module.exports = requireAuth;
