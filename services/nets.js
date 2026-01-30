const axios = require("axios");

exports.generateQrCode = async (req, res) => {
  const { cartTotal } = req.body;
  console.log(cartTotal);
  try {
    const requestBody = {
      txn_id: "sandbox_nets|m|8ff8e5b6-d43e-4786-8ac5-7accf8c5bd9b", // Default for testing
      amt_in_dollars: cartTotal,
      notify_mobile: 0,
    };

    const apiKey = process.env.API_KEY || process.env.API;
    const projectId = process.env.PROJECT_ID;

    const response = await axios.post(
      `https://sandbox.nets.openapipaas.com/api/v1/common/payments/nets-qr/request`,
      requestBody,
      {
        headers: {
          "api-key": apiKey,
          "project-id": projectId,
        },
      }
    );

    const getCourseInitIdParam = () => {
      try {
        require.resolve("./../course_init_id");
        const { courseInitId } = require("../course_init_id");
        console.log("Loaded courseInitId:", courseInitId);

        return courseInitId ? `${courseInitId}` : "";
      } catch (error) {
        return "";
      }
    };

    const qrData = response.data.result.data;
    console.log({ qrData });

    if (
      qrData.response_code === "00" &&
      qrData.txn_status === 1 &&
      qrData.qr_code
    ) {
      console.log("QR code generated successfully");

      // Store transaction retrieval reference for later use
      const txnRetrievalRef = qrData.txn_retrieval_ref;
      const courseInitId = getCourseInitIdParam();

      const webhookUrl = `https://sandbox.nets.openapipaas.com/api/v1/common/payments/nets/webhook?txn_retrieval_ref=${txnRetrievalRef}&course_init_id=${courseInitId}`;

      console.log("Transaction retrieval ref:" + txnRetrievalRef);
      console.log("courseInitId:" + courseInitId);
      console.log("webhookUrl:" + webhookUrl);

      
      const payload = {
        total: cartTotal,
        title: "Scan to Pay",
        qrCodeUrl: `data:image/png;base64,${qrData.qr_code}`,
        txnRetrievalRef: txnRetrievalRef,
        courseInitId: courseInitId,
        networkCode: qrData.network_status,
        timer: 300,
        webhookUrl: webhookUrl,
        fullNetsResponse: response.data,
        apiKey: apiKey,
        projectId: projectId,
      };

      if (req.headers.accept && req.headers.accept.includes('application/json')) {
        return res.json(payload);
      }

      return res.render("netsQr", payload);
    } else {
      // Handle partial or failed responses
      let errorMsg = "An error occurred while generating the QR code.";
      if (qrData.network_status !== 0) {
        errorMsg =
          qrData.error_message || "Transaction failed. Please try again.";
      }

      if (req.headers.accept && req.headers.accept.includes('application/json')) {
        return res.status(400).json({
          errorMsg,
          responseCode: qrData.response_code || "N.A.",
          instructions: qrData.instruction || ""
        });
      }

      return res.render("netsQrFail", {
        title: "Error",
        responseCode: qrData.response_code || "N.A.",
        instructions: qrData.instruction || "",
        errorMsg: errorMsg,
      });
    }
  } catch (error) {
    console.error("Error in generateQrCode:", error.message);
    if (req.headers.accept && req.headers.accept.includes('application/json')) {
      return res.status(500).json({ errorMsg: "Failed to generate NETS QR." });
    }
    return res.redirect("/nets-qr/fail");
  }
};
