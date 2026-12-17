# Compatibility — GameVerse Web

- **GameVerse-Backend**: every dynamic feature goes through the
  `gameverse-api` Worker (auth, discovery, wallet, Studio publish,
  admin). The web build must tolerate the previous backend release
  during deploys (Pages and Worker deploy independently); breaking API
  changes need a coordinated release and a major bump here.
- **GameVerse-Android**: Download page links the current APK and shows
  its version/build stamp; game-details chips and Play flow mirror the
  app (Play goes to Resource loading, no download popup).
- **GameVerse-SDK 0.1.0**: Studio publishes `.gvpkg` format v2 packages
  through the backend; the SDK builder must produce packages Studio
  accepts, and vice versa.
- No gameplay, no server secrets, and no direct database access in
  this repo — by design.
