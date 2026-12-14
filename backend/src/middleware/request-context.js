const { randomUUID } = require("node:crypto");

function requestContext(req, res, next) {
  const supplied = req.headers["x-request-id"];

  const id =
    typeof supplied === "string" &&
    /^[a-zA-Z0-9._-]{1,100}$/.test(supplied)
      ? supplied
      : randomUUID();

  req.requestId = id;
  res.setHeader("X-Request-ID", id);

  next();
}

module.exports = { requestContext };