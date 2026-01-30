const netsController = {
    showNetsQr(req, res) {
        // Render a static NETS QR page with a placeholder QR image.
        return res.render('netsQr', {
            title: 'NETS QR Payment',
            qrCodeUrl: '/images/netsQrInfo.png',
            enableSse: false,
            apiKey: '',
            projectId: '',
            fullNetsResponse: {},
            txnRetrievalRef: '',
            courseInitId: ''
        });
    }
};

module.exports = netsController;
