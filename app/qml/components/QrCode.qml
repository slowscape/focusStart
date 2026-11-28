import QtQuick

// Paints one QR code from backend.phoneCodes(): black squares on white with the standard
// 4-module quiet border. Always black on white (phones read that best), in either theme.
// Module size is a whole number of pixels so edges stay crisp.
Item {
    id: qr
    property var rows: []
    readonly property int modules: rows.length
    readonly property int cell: modules > 0 ? Math.max(1, Math.floor(Math.min(width, height) / (modules + 8))) : 1
    readonly property int side: (modules + 8) * cell

    onRowsChanged: canvas.requestPaint()
    onCellChanged: canvas.requestPaint()

    Rectangle {
        anchors.centerIn: parent
        width: qr.side; height: qr.side
        color: "white"
        radius: 4
        Canvas {
            id: canvas
            anchors.fill: parent
            renderStrategy: Canvas.Immediate
            onPaint: {
                var ctx = getContext("2d")
                ctx.reset()
                ctx.fillStyle = "black"
                var c = qr.cell
                for (var y = 0; y < qr.modules; y++) {
                    var row = qr.rows[y]
                    var x = 0
                    while (x < row.length) {         // one rectangle per run of dark modules
                        if (row[x] !== "1") { x++; continue }
                        var start = x
                        while (x < row.length && row[x] === "1") x++
                        ctx.fillRect((start + 4) * c, (y + 4) * c, (x - start) * c, c)
                    }
                }
            }
        }
    }
}
