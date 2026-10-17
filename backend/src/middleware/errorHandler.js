function errorHandler(err, req, res, next) {
    console.error(err);
    res.status(err.status || 500).json({
        message: err.message || 'Serverda kutilmagan xatolik yuz berdi'
    });
}

module.exports = errorHandler;
