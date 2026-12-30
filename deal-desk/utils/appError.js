class AppError extends Error {
    constructor({ statusCode, publicMessage, code } = {}) {
        if (!Number.isInteger(statusCode) || statusCode < 400 || statusCode > 599) {
            throw new TypeError('AppError statusCode must be an HTTP error status');
        }

        if (
            typeof publicMessage !== 'string' ||
            publicMessage.trim().length === 0 ||
            publicMessage.length > 200 ||
            /[\r\n\u0000-\u001f]/.test(publicMessage)
        ) {
            throw new TypeError('AppError requires a safe publicMessage');
        }

        if (code !== undefined && !/^[A-Z][A-Z0-9_]{0,63}$/.test(code)) {
            throw new TypeError('AppError code must be a stable uppercase identifier');
        }

        super(publicMessage);
        this.name = 'AppError';
        this.statusCode = statusCode;
        this.publicMessage = publicMessage;
        if (code !== undefined) {
            this.code = code;
        }
    }
}

module.exports = AppError;
