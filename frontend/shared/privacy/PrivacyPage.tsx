import { Link } from "react-router-dom"


const UPDATED = "03/11/2026"

function Section({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <section className="flex flex-col gap-2">
            <h2 className="font-display text-lg font-bold text-foreground">{title}</h2>
            <div className="flex flex-col gap-2 font-sans text-sm leading-relaxed text-muted-foreground">
                {children}
            </div>
        </section>
    )
}

function Bullets({ items }: { items: Array<React.ReactNode> }) {
    return (
        <ul className="list-disc pl-5">
            {items.map((item, index) => (
                <li key={index}>{item}</li>
            ))}
        </ul>
    )
}

export function PrivacyPage() {
    return (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 md:py-10">
            <header className="flex flex-col gap-1">
                <h1 className="font-display text-2xl font-bold uppercase text-foreground">
                    Chính sách quyền riêng tư
                </h1>
                <p className="font-sans text-sm text-muted-foreground">Cập nhật lần cuối: {UPDATED}</p>
            </header>

            <div className="flex flex-col gap-6 pb-10">
                <Section title="1. Phạm vi">
                    <p>
                        Chính sách này áp dụng cho hệ thống thi đấu AOC dùng để tổ chức và
                        phát sóng các trận đấu: trang dành cho thí sinh (đăng nhập bằng tài khoản
                        riêng) và trang dành cho khán giả. Bên vận hành giải — ban điều hành hoặc đơn
                        vị tổ chức — là bên quyết định dữ liệu nào được tạo ra trong giải của họ.
                    </p>
                </Section>

                <Section title="2. Dữ liệu chúng tôi lưu">
                    <Bullets
                        items={[
                            <>
                                <b>Danh tính khi vào trận</b>: tên hiển thị, ghế bạn ngồi, thời điểm vào.
                            </>,
                            <>
                                <b>Tài khoản</b> (do ban điều hành tạo): tên đăng nhập, tên hiển thị,
                                băm mật khẩu (Argon2 — mật khẩu gốc không bao giờ được lưu) và địa
                                chỉ email nếu có. Xem mục 3.
                            </>,
                            <>
                                <b>Dữ liệu thi đấu</b>: câu trả lời và đáp án bạn chọn, thời điểm nộp,
                                điểm, kết quả, thứ hạng, các điều chỉnh điểm của ban điều hành (kèm lý do).
                            </>,
                            <>
                                <b>Nhật ký vận hành</b>: thao tác của ban điều hành trên giải (mở trận,
                                bắt đầu vòng, chấm điểm) để đối chiếu khi có khiếu nại.
                            </>,
                            <>
                                <b>Nhật ký máy chủ</b>: thông tin kỹ thuật của yêu cầu (thời điểm, địa
                                chỉ IP, loại yêu cầu) dùng để chống lạm dụng và xử lý sự cố.
                            </>,
                        ]}
                    />
                </Section>

                <Section title="3. Tài khoản thí sinh">
                    <p>
                        Tài khoản thí sinh là tài khoản bạn tự tạo: đăng ký bằng email và mật khẩu do
                        chính bạn đặt, hoặc đăng nhập bằng Google — hệ thống tạo tài khoản ngay ở lần
                        đăng nhập đó. Ban tổ chức không tạo tài khoản và không cấp mật khẩu cho bạn;
                        họ chỉ đưa tài khoản đã có của bạn vào danh sách của một giải để bạn vào thi.
                    </p>
                    <Bullets
                        items={[
                            <>
                                <b>Chúng tôi lưu gì</b>: tên đăng nhập, tên hiển thị, băm mật khẩu theo
                                Argon2 (mật khẩu gốc không bao giờ được lưu dưới bất kỳ hình thức nào),
                                địa chỉ email nếu có, ảnh đại diện khi bạn đăng nhập Google, và Discord ID
                                nếu bạn tự nhập ở trang cài đặt tài khoản.
                            </>,
                            <>
                                <b>Mật khẩu</b>: do chính bạn đặt. Tài khoản đăng nhập bằng Google không có
                                mật khẩu riêng cho đến khi bạn tự đặt một cái — từ đó bạn đăng nhập được
                                bằng cả hai đường. Mỗi lần đặt hoặc đổi mật khẩu, mọi phiên khác của bạn bị
                                đăng xuất.
                            </>,
                            <>
                                <b>Địa chỉ email (nếu có)</b>: dùng để đăng nhập, và để nhận mã đặt lại mật
                                khẩu khi bạn quên. Hệ thống không gửi thư xác thực — không có liên kết nào
                                để chờ.
                            </>,
                            <>
                                <b>Cookie phiên</b>: sau khi đăng nhập, một cookie giữ phiên của bạn
                                (không đọc được bằng JavaScript, tự hết hạn). Đăng xuất sẽ xoá nó ngay.
                            </>,
                            <>
                                <b>Quên mật khẩu</b>: dùng mục “Quên mật khẩu” ở trang đăng nhập — mã đặt
                                lại mật khẩu gửi tới email của bạn. Tài khoản đăng nhập bằng Google không
                                cần mật khẩu: cứ đăng nhập lại bằng Google.
                            </>,
                        ]}
                    />
                    <p>
                        <b>Xoá tài khoản</b>: bạn có thể yêu cầu ban tổ chức xoá tài khoản (tên đăng
                        nhập, băm mật khẩu, email nếu có, phiên đăng nhập). Dòng thành tích của bạn
                        trong các trận đã đấu cũng được <b>rút khỏi bảng điểm</b> của giải; các thí
                        sinh xếp dưới được đôn lên một bậc (mục 9).
                    </p>
                </Section>

                <Section title="4. Camera và micro">
                    <p>
                        Camera/micro chỉ được dùng khi bạn vào trận với tư cách thí sinh. Trình duyệt
                        sẽ hỏi quyền trước, và bạn có thể từ chối — khi đó bạn vẫn thi đấu được, chỉ là
                        không có hình.
                    </p>
                    <Bullets
                        items={[
                            <>
                                <b>Ai xem được</b>: ban điều hành của giải, các thí sinh cùng trận, và
                                khán giả của giải (nếu ban tổ chức mở phần xem công khai). Người khác
                                không vào được phòng của trận.
                            </>,
                            <>
                                <b>Chúng tôi không ghi âm, không ghi hình</b>. Hình và tiếng được truyền
                                trực tiếp trong phòng của trận; khi bạn rời trận, luồng đó kết thúc.
                            </>,
                            <>
                                <b>Bạn tắt được bất cứ lúc nào</b>: nút micro/camera trên màn hình thi
                                đấu, hoặc thu hồi quyền trong cài đặt trình duyệt.
                            </>,
                            <>
                                <b>Máy chủ truyền hình</b> do ban tổ chức tự vận hành (LiveKit), không
                                phải dịch vụ bên thứ ba.
                            </>,
                        ]}
                    />
                </Section>

                <Section title="5. Cookie và phiên đăng nhập">
                    <p>
                        Hệ thống chỉ dùng cookie cần thiết để giữ phiên của bạn (cookie không đọc được
                        bằng JavaScript, hết hạn sau một khoảng thời gian, chỉ gửi tới đúng tên miền của
                        giải). Không có cookie quảng cáo, không có mã theo dõi của bên thứ ba, không có
                        công cụ phân tích hành vi.
                    </p>
                </Section>

                <Section title="6. Mục đích và căn cứ xử lý">
                    <Bullets
                        items={[
                            "Tổ chức, điều hành và phát sóng trận đấu; tính điểm và xếp hạng.",
                            "Xác định bạn là ai trong trận để gán câu trả lời và điểm cho đúng người.",
                            "Giữ lịch sử thi đấu của bạn qua các giải (khi có tài khoản).",
                            "Chống lạm dụng và xử lý sự cố kỹ thuật.",
                        ]}
                    />
                    <p>
                        Căn cứ: sự đồng ý của bạn khi vào trận và khi cho phép camera/micro, và việc
                        thực hiện hoạt động tổ chức giải mà bạn tham gia.
                    </p>
                </Section>

                <Section title="7. Chia sẻ với ai">
                    <Bullets
                        items={[
                            <>
                                <b>Ban điều hành và ban tổ chức giải</b> — những người trực tiếp vận
                                hành trận của bạn.
                            </>,
                            <>
                                <b>Khán giả</b> — chỉ phần công khai của giải: bảng điểm, kết quả, và
                                hình ảnh nếu ban tổ chức mở xem.
                            </>,
                            <>
                                <b>Google</b> — chỉ khi bạn chọn đăng nhập bằng Google: hệ thống nhận
                                tên, email và ảnh đại diện từ tài khoản Google của bạn. Không có dữ liệu
                                nào khác được gửi cho Google, và dữ liệu nhận được không dùng cho mục
                                đích nào khác ngoài việc nhận diện bạn.
                            </>,
                        ]}
                    />
                    <p>Chúng tôi không bán, không cho thuê và không trao đổi dữ liệu cá nhân.</p>
                </Section>

                <Section title="8. Lưu trong bao lâu">
                    <Bullets
                        items={[
                            "Dữ liệu thi đấu (câu trả lời, điểm, kết quả) được giữ cùng với giải, vì đó là biên bản của kỳ thi.",
                            "Tài khoản thí sinh được giữ cho tới khi bạn yêu cầu xoá (mục 3); khi xoá, dòng thành tích của bạn trong bảng điểm cũng được rút.",
                            "Hình và tiếng không được lưu trên máy chủ của chúng tôi.",
                            "Nhật ký máy chủ được giữ trong thời gian cần thiết để điều tra sự cố.",
                        ]}
                    />
                </Section>

                <Section title="9. Quyền của bạn">
                    <Bullets
                        items={[
                            "Biết dữ liệu nào đang được lưu về mình.",
                            "Yêu cầu sửa tên hiển thị hoặc email (ban điều hành sửa trực tiếp trong tab Thí sinh).",
                            "Từ chối hoặc thu hồi quyền camera/micro bất cứ lúc nào.",
                            "Yêu cầu xoá khỏi danh sách thí sinh khi chưa thi đấu.",
                            "Yêu cầu xoá tài khoản của bạn — dòng thành tích của bạn trong bảng điểm cũng được rút (mục 3).",
                            "Khiếu nại về việc xử lý dữ liệu với ban tổ chức.",
                        ]}
                    />
                    <p>
                        Lưu ý: rút thành tích là thao tác không hoàn tác được — người xếp dưới bạn được
                        đôn lên và bảng điểm của giải được tính lại.
                    </p>
                </Section>

                <Section title="10. Bảo mật">
                    <p>
                        Phiên đăng nhập dùng cookie không đọc được bằng JavaScript; mật khẩu của bạn
                        và của ban điều hành đều được băm (Argon2 — không lưu mật khẩu gốc), và đăng
                        nhập ban điều hành có xác thực hai lớp; mỗi yêu cầu được kiểm tra quyền theo
                        vai trò trong giải. Không có hệ thống nào an toàn tuyệt đối — nếu bạn phát
                        hiện lỗ hổng, hãy báo cho ban tổ chức.
                    </p>
                </Section>

                <Section title="11. Thí sinh dưới 18 tuổi">
                    <p>
                        Giải có thể có thí sinh chưa thành niên. Với thí sinh dưới 18 tuổi, ban tổ chức
                        cần có sự đồng ý của cha mẹ hoặc người giám hộ trước khi bật camera/micro, và
                        thí sinh có thể chọn không bật hình.
                    </p>
                </Section>

                <Section title="12. Thay đổi chính sách">
                    <p>
                        Khi chính sách thay đổi, ngày “cập nhật lần cuối” ở trên sẽ đổi. Thay đổi quan
                        trọng sẽ được ban tổ chức thông báo trước khi áp dụng cho giải đang diễn ra.
                    </p>
                </Section>

                <Section title="13. Liên hệ">
                    <p>
                        Mọi câu hỏi hoặc yêu cầu về dữ liệu cá nhân, liên hệ ban tổ chức giải của bạn
                        (thông tin liên hệ do ban tổ chức công bố cùng thể lệ giải). Bạn cũng có thể hỏi
                        trực tiếp ban điều hành trong lúc giải đang diễn ra.
                    </p>
                </Section>

                <p className="border-t pt-4 text-sm text-muted-foreground">
                    Xem thêm{" "}
                    <Link to="/" className="underline underline-offset-4 hover:text-foreground">
                        lịch thi đấu và thể lệ giải
                    </Link>
                    .
                </p>
            </div>
        </div>
    )
}
