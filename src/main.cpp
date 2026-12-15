#include "glsleffectinstaller.h"
#include "mainwindow.h"

#include <QApplication>
#include <QCommandLineOption>
#include <QCommandLineParser>
#include <QTextStream>

int main(int argc, char *argv[])
{
    QApplication app(argc, argv);
    QCoreApplication::setApplicationName(QStringLiteral("prism"));
    QCoreApplication::setApplicationVersion(QStringLiteral("0.5.1"));

    QCommandLineParser parser;
    parser.setApplicationDescription(QStringLiteral("Import GLSL shaders as standalone KWin animation effects."));
    parser.addHelpOption();
    parser.addVersionOption();

    const QCommandLineOption installOption(QStringLiteral("install"), QStringLiteral("Install or replace an effect package non-interactively."));
    const QCommandLineOption nameOption(QStringLiteral("name"), QStringLiteral("Effect name."), QStringLiteral("name"));
    const QCommandLineOption categoryOption(QStringLiteral("category"), QStringLiteral("Category id: open-close or minimize-restore."), QStringLiteral("category"));
    QStringList anchors{QStringLiteral("off")};
    for (const auto &anchor : GlslEffectInstaller::taskbarAnchors()) {
        anchors.append(anchor.id);
    }
    const QCommandLineOption anchorOption(QStringLiteral("taskbar-anchor"),
        QStringLiteral("Window point to move to the task button (minimize-restore only): %1.").arg(anchors.join(QStringLiteral(", "))),
        QStringLiteral("point"), QStringLiteral("off"));
    const QCommandLineOption reverseOption(QStringLiteral("reverse-on-interrupt"),
        QStringLiteral("Reverse active taskbar animations on quick toggles. Use with matching shader pairs."));
    const QCommandLineOption kdlOption(QStringLiteral("kdl"), QStringLiteral("Path to a supported .kdl file containing window-open/window-close custom shaders."), QStringLiteral("path"));
    const QCommandLineOption firstOption(QStringLiteral("first"), QStringLiteral("Path to the first shader file."), QStringLiteral("path"));
    const QCommandLineOption secondOption(QStringLiteral("second"), QStringLiteral("Path to the second shader file."), QStringLiteral("path"));
    const QCommandLineOption reuseOption(QStringLiteral("reuse-first-for-both"), QStringLiteral("Reuse the first shader for both directions when the second shader is omitted."));

    parser.addOption(installOption);
    parser.addOption(nameOption);
    parser.addOption(categoryOption);
    parser.addOption(anchorOption);
    parser.addOption(reverseOption);
    parser.addOption(kdlOption);
    parser.addOption(firstOption);
    parser.addOption(secondOption);
    parser.addOption(reuseOption);
    parser.process(app);

    const bool minimize = parser.value(categoryOption).trimmed() == QStringLiteral("minimize-restore");
    if ((parser.isSet(anchorOption) || parser.isSet(reverseOption)) && (!parser.isSet(installOption) || !minimize)) {
        QTextStream(stderr) << "Taskbar options require --install --category minimize-restore." << Qt::endl;
        return 1;
    }

    if (parser.isSet(installOption)) {
        GlslEffectInstaller installer;
        GlslEffectInstaller::InstallRequest request;
        request.effectName = parser.value(nameOption).trimmed();
        request.kdlPath = parser.value(kdlOption).trimmed();
        request.firstShaderPath = parser.value(firstOption).trimmed();
        request.secondShaderPath = parser.value(secondOption).trimmed();
        request.reuseSingleShaderForBoth = parser.isSet(reuseOption);

        if (minimize) {
            request.category = GlslEffectInstaller::Category::MinimizeRestore;
            const QString anchor = parser.value(anchorOption).trimmed();
            if (!anchors.contains(anchor)) {
                QTextStream(stderr) << "Expected --taskbar-anchor to be one of " << anchors.join(QStringLiteral(", ")) << Qt::endl;
                return 1;
            }
            if (anchor != QStringLiteral("off")) {
                request.taskbarAnchor = anchor;
            }
            request.reverseOnInterrupt = parser.isSet(reverseOption);
        } else {
            request.category = GlslEffectInstaller::Category::OpenClose;
        }

        const GlslEffectInstaller::InstallResult result = installer.installEffect(request);
        QTextStream stream(result.ok ? stdout : stderr);
        stream << result.message << Qt::endl;
        if (result.ok) {
            stream << result.packagePath << Qt::endl;
            return 0;
        }
        return 1;
    }

    MainWindow window;
    window.show();

    return app.exec();
}
