"""Generate a complete, dependency-free Xcode project on any host."""
from pathlib import Path
import hashlib, json

root=Path('apps/ios')
def ident(value): return hashlib.sha256(value.encode()).hexdigest()[:24].upper()
def q(value): return json.dumps(str(value))
files=sorted((root/'Scholarium').glob('*.swift'))
objects=[]
def add(key,body): objects.append(f'{ident(key)} = {{ {body} }};')
for f in files:
 add('file:'+f.name, f'isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = {q(f.name)}; sourceTree = "<group>";')
 add('build:'+f.name,f'isa = PBXBuildFile; fileRef = {ident("file:"+f.name)};')
add('assets','isa = PBXFileReference; lastKnownFileType = folder.assetcatalog; path = Assets.xcassets; sourceTree = "<group>";')
add('assets-build',f'isa = PBXBuildFile; fileRef = {ident("assets")};')
add('config','isa = PBXFileReference; lastKnownFileType = text.xcconfig; path = Config.xcconfig; sourceTree = "<group>";')
add('product','isa = PBXFileReference; explicitFileType = wrapper.application; path = Scholarium.app; sourceTree = BUILT_PRODUCTS_DIR;')
add('appgroup',f'isa = PBXGroup; children = ({",".join(ident("file:"+f.name) for f in files)},{ident("assets")}); path = Scholarium; sourceTree = "<group>";')
add('products',f'isa = PBXGroup; children = ({ident("product")}); name = Products; sourceTree = "<group>";')
add('root',f'isa = PBXGroup; children = ({ident("appgroup")},{ident("config")},{ident("products")}); sourceTree = "<group>";')
add('sources',f'isa = PBXSourcesBuildPhase; buildActionMask = 2147483647; files = ({",".join(ident("build:"+f.name) for f in files)}); runOnlyForDeploymentPostprocessing = 0;')
add('resources',f'isa = PBXResourcesBuildPhase; buildActionMask = 2147483647; files = ({ident("assets-build")}); runOnlyForDeploymentPostprocessing = 0;')
add('frameworks','isa = PBXFrameworksBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0;')
for mode in ['Debug','Release']:
 add('project-'+mode,f'isa = XCBuildConfiguration; buildSettings = {{ SDKROOT = iphoneos; IPHONEOS_DEPLOYMENT_TARGET = 18.0; CLANG_ENABLE_MODULES = YES; SWIFT_VERSION = 5.0; SWIFT_OPTIMIZATION_LEVEL = {q("-Onone" if mode=="Debug" else "-O")}; }}; name = {mode};')
 add('app-'+mode,f'''isa = XCBuildConfiguration; baseConfigurationReference = {ident('config')}; buildSettings = {{ PRODUCT_BUNDLE_IDENTIFIER = org.researcher.app; PRODUCT_MODULE_NAME = Researcher; ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon; PRODUCT_NAME = "$(TARGET_NAME)"; GENERATE_INFOPLIST_FILE = NO; INFOPLIST_FILE = Scholarium/Info.plist; CODE_SIGN_ENTITLEMENTS = Scholarium/Scholarium.entitlements; CODE_SIGN_STYLE = Automatic; CURRENT_PROJECT_VERSION = 1; MARKETING_VERSION = 0.1.0; TARGETED_DEVICE_FAMILY = "1,2"; SWIFT_EMIT_LOC_STRINGS = YES; ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME = AccentColor; }}; name = {mode};''')
for target in ['project','app']:
 add(target+'-configs',f'isa = XCConfigurationList; buildConfigurations = ({ident(target+"-Debug")},{ident(target+"-Release")}); defaultConfigurationIsVisible = 0; defaultConfigurationName = Release;')
add('target',f'isa = PBXNativeTarget; buildConfigurationList = {ident("app-configs")}; buildPhases = ({ident("sources")},{ident("frameworks")},{ident("resources")}); buildRules = (); dependencies = (); name = Scholarium; productName = Scholarium; productReference = {ident("product")}; productType = "com.apple.product-type.application";')
add('project',f'isa = PBXProject; attributes = {{ LastUpgradeCheck = 1600; }}; buildConfigurationList = {ident("project-configs")}; compatibilityVersion = "Xcode 14.0"; developmentRegion = en; knownRegions = (en,Base); mainGroup = {ident("root")}; productRefGroup = {ident("products")}; projectDirPath = ""; projectRoot = ""; targets = ({ident("target")});')
project=root/'Scholarium.xcodeproj'; project.mkdir(exist_ok=True)
(project/'project.pbxproj').write_text('// !$*UTF8*$!\n{ archiveVersion = 1; classes = {}; objectVersion = 56; objects = {\n'+'\n'.join(objects)+'\n}; rootObject = '+ident('project')+'; }\n',encoding='utf-8')
scheme=project/'xcshareddata/xcschemes'; scheme.mkdir(parents=True,exist_ok=True)
ref=f'<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="{ident("target")}" BuildableName="Scholarium.app" BlueprintName="Scholarium" ReferencedContainer="container:Scholarium.xcodeproj"/>'
(scheme/'Scholarium.xcscheme').write_text(f'''<?xml version="1.0" encoding="UTF-8"?>
<Scheme LastUpgradeVersion="1600" version="1.3"><BuildAction parallelizeBuildables="YES" buildImplicitDependencies="YES"><BuildActionEntries><BuildActionEntry buildForTesting="YES" buildForRunning="YES" buildForProfiling="YES" buildForArchiving="YES" buildForAnalyzing="YES">{ref}</BuildActionEntry></BuildActionEntries></BuildAction><TestAction buildConfiguration="Debug"/><LaunchAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.IDEFoundation.Launcher.LLDB" launchStyle="0" useCustomWorkingDirectory="NO" ignoresPersistentStateOnLaunch="NO" debugDocumentVersioning="YES" debugServiceExtension="internal" allowLocationSimulation="YES"><BuildableProductRunnable runnableDebuggingMode="0">{ref}</BuildableProductRunnable></LaunchAction><ProfileAction buildConfiguration="Release"><BuildableProductRunnable runnableDebuggingMode="0">{ref}</BuildableProductRunnable></ProfileAction><AnalyzeAction buildConfiguration="Debug"/><ArchiveAction buildConfiguration="Release" revealArchiveInOrganizer="YES"/></Scheme>''',encoding='utf-8')
