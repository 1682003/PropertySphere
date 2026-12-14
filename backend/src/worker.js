const { Worker } = require("bullmq");
const { connection } = require("./jobs/queues");

const worker = new Worker(
  "propertiesphere-notifications",
  async (job) => {
    const payload = job.data || {};

    if (!payload.type || !payload.recipient) {
      throw new Error("Notification job requires type and recipient.");
    }

    console.log(JSON.stringify({
      level: "info",
      event: "notification_job_simulated",
      jobId: job.id,
      type: payload.type,
      recipient: payload.recipient,
      simulated: true,
      delivered: false,
      timestamp: new Date().toISOString()
    }));

    return {
      success: true,
      simulated: true,
      delivered: false,
      jobId: job.id
    };
  },
  {
    connection,
    concurrency: 5
  }
);

worker.on("completed", (job) => {
  console.log(JSON.stringify({
    level: "info",
    event: "job_completed",
    jobId: job.id
  }));
});

worker.on("failed", (job, error) => {
  console.error(JSON.stringify({
    level: "error",
    event: "job_failed",
    jobId: job?.id,
    message: error.message
  }));
});

async function shutdown(signal) {
  console.log(JSON.stringify({
    event: "worker_shutdown",
    signal
  }));

  try {
    await worker.close();
    process.exit(0);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

console.log(JSON.stringify({
  level: "info",
  event: "notification_worker_started",
  queue: "propertiesphere-notifications",
  concurrency: 5
}));