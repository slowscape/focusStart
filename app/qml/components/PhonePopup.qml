import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import "../theme"

// "Send to phone": QR code(s) that open My Day or a list as a checklist on a phone.
// Several codes (a long list) cycle on their own every few seconds; the dots pick one.
Popup {
    id: pop
    property var info: ({})
    readonly property var codes: info.codes || []
    property int index: 0

    function openFor(kind) {
        info = backend.phoneCodes(kind)
        index = 0
        open()
    }

    parent: Overlay.overlay
    anchors.centerIn: parent
    width: Math.min(420, appWindow.width - 24)
    modal: true
    focus: true
    padding: Theme.s4
    topPadding: Theme.s4; bottomPadding: Theme.s4; leftPadding: Theme.s4; rightPadding: Theme.s4
    topInset: 0; bottomInset: 0; leftInset: 0; rightInset: 0
    background: Rectangle { radius: Theme.radius; color: Theme.card; border.color: Theme.cardBorder }

    Timer {
        running: pop.opened && pop.codes.length > 1
        interval: 2500
        repeat: true
        onTriggered: pop.index = (pop.index + 1) % pop.codes.length
    }

    contentItem: ColumnLayout {
        spacing: Theme.s2
        RowLayout {
            Layout.fillWidth: true
            Label {
                Layout.fillWidth: true
                text: "Send to phone"
                font.pixelSize: Theme.fontTitle
                font.weight: Font.DemiBold
                wrapMode: Text.Wrap
            }
            IconButton { icon_: "close"; tip: "Close"; onClicked: pop.close() }
        }
        Label {
            Layout.fillWidth: true
            wrapMode: Text.Wrap
            visible: !pop.info.error
            color: Theme.subtext
            textFormat: Text.PlainText
            text: pop.info.tasks === 0
                  ? "Nothing to send from " + pop.info.heading + " yet."
                  : (pop.codes.length > 1
                     ? "Point your phone's camera at each code (they change on their own) and open the link each time."
                     : "Point your phone's camera at the code and open the link.")
        }
        Label {
            Layout.fillWidth: true
            visible: !!pop.info.error
            wrapMode: Text.Wrap
            text: pop.info.error || ""
        }
        QrCode {
            visible: pop.codes.length > 0 && pop.info.tasks > 0
            Layout.fillWidth: true
            Layout.preferredHeight: width
            rows: pop.codes.length > 0 ? pop.codes[Math.min(pop.index, pop.codes.length - 1)].rows : []
        }
        RowLayout {   // which code (several codes only)
            visible: pop.codes.length > 1
            Layout.alignment: Qt.AlignHCenter
            spacing: Theme.s2
            Label { text: "Code " + (pop.index + 1) + " of " + pop.codes.length; color: Theme.subtext }
            Repeater {
                model: pop.codes.length
                Rectangle {
                    required property int index
                    width: 10; height: 10; radius: 5
                    color: index === pop.index ? Theme.accent : Theme.track
                    TapHandler { onTapped: pop.index = parent.index }
                }
            }
        }
        Label {
            Layout.fillWidth: true
            visible: !pop.info.error && pop.info.tasks > 0
            wrapMode: Text.Wrap
            color: Theme.subtext
            font.pixelSize: Theme.fontSmall
            textFormat: Text.PlainText
            text: pop.info.heading + ": " + Theme.plural(pop.info.tasks || 0, "task")
                  + " with their open steps. The tasks travel inside the link and stay on your phone; "
                  + "ticks there don't come back here."
        }
    }
}
